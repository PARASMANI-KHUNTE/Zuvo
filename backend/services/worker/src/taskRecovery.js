const STREAM_NAME = "zuvo_tasks";
const GROUP_NAME = "worker_group";
const DLQ_KEY = "zuvo_dlq";

const MAX_RETRIES = 5;
const LOCK_TTL_SECONDS = 60;
const RECOVERY_MIN_IDLE_MS = LOCK_TTL_SECONDS * 1000;
const RECOVERY_INTERVAL_MS = 30 * 1000;
const RECOVERY_BATCH_SIZE = 50;

const lockKey = (id) => `zuvo:worker:processed:${id}`;

const buildRetryTask = (task, originalId) => ({
    ...task,
    correlationId: task.correlationId || `req_${originalId}`,
    retryOf: task.retryOf || originalId
});

/**
 * Release the in-flight lock, then either requeue for another attempt or move
 * the task to the DLQ. The original stream entry is acknowledged only after
 * its replacement (or DLQ entry) has been durably written.
 */
const handleTaskFailure = async ({
    redisClient,
    publish,
    id,
    task,
    error,
    forceDlq = false
}) => {
    await redisClient.del(lockKey(id));

    const retries = task?.retries || 0;
    const sendToDlq = forceDlq || retries > MAX_RETRIES;

    if (!sendToDlq) {
        const retryTask = buildRetryTask(task, id);
        await publish(STREAM_NAME, retryTask);
        await redisClient.xAck(STREAM_NAME, GROUP_NAME, id);
        return { action: "retry", task: retryTask };
    }

    await redisClient.lPush(DLQ_KEY, JSON.stringify({
        originalId: id,
        task,
        error: error?.message || "Max retries exceeded",
        timestamp: Date.now()
    }));
    await redisClient.xAck(STREAM_NAME, GROUP_NAME, id);
    return { action: "dlq" };
};

/** Normalize the XAUTOCLAIM reply so callers can process stalled messages. */
const parseClaimedMessages = (reply) => ({
    nextId: reply?.nextId || "0-0",
    messages: (reply?.messages || [])
        .filter(Boolean)
        .map(message => ({ id: message.id, data: message.message }))
});

const claimStalledTasks = async (redisClient, consumerName, startId = "0-0") => {
    const reply = await redisClient.xAutoClaim(
        STREAM_NAME,
        GROUP_NAME,
        consumerName,
        RECOVERY_MIN_IDLE_MS,
        startId,
        { COUNT: RECOVERY_BATCH_SIZE }
    );

    return parseClaimedMessages(reply);
};

module.exports = {
    STREAM_NAME,
    GROUP_NAME,
    DLQ_KEY,
    MAX_RETRIES,
    LOCK_TTL_SECONDS,
    RECOVERY_MIN_IDLE_MS,
    RECOVERY_INTERVAL_MS,
    RECOVERY_BATCH_SIZE,
    lockKey,
    buildRetryTask,
    handleTaskFailure,
    parseClaimedMessages,
    claimStalledTasks
};
