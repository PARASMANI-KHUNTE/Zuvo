const toPositiveInt = (value, fallback) => {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const STREAM_NAME = process.env.WORKER_STREAM_NAME || "zuvo_tasks";
const GROUP_NAME = process.env.WORKER_GROUP_NAME || "worker_group";
const DLQ_STREAM = process.env.WORKER_DLQ_STREAM || `${STREAM_NAME}:dlq`;
const DLQ_MAX_LENGTH = toPositiveInt(process.env.WORKER_DLQ_MAX_LENGTH, 10000);

const MAX_RETRIES = toPositiveInt(process.env.WORKER_MAX_RETRIES, 3);
const LOCK_TTL_SECONDS = toPositiveInt(process.env.WORKER_LOCK_TTL_SECONDS, 60);
const RECOVERY_MIN_IDLE_MS = toPositiveInt(process.env.WORKER_RECOVERY_MIN_IDLE_MS, LOCK_TTL_SECONDS * 1000);
const RECOVERY_INTERVAL_MS = toPositiveInt(process.env.WORKER_RECOVERY_INTERVAL_MS, 30 * 1000);
const RECOVERY_BATCH_SIZE = toPositiveInt(process.env.WORKER_RECOVERY_BATCH_SIZE, 50);

const lockKey = (id) => `zuvo:worker:processed:${id}`;

const buildRetryTask = (task, originalId) => ({
    ...task,
    correlationId: task.correlationId || `req_${originalId}`,
    retryOf: task.retryOf || originalId
});

const parseDlqEntries = (entries = []) => entries
    .filter(Boolean)
    .map((entry) => {
        const message = entry.message || {};

        let task = message.task ?? null;
        if (typeof task === "string") {
            try {
                task = JSON.parse(task);
            } catch {
                // Keep the raw payload when it cannot be parsed so operators can inspect it.
            }
        }

        return {
            id: entry.id,
            originalId: message.originalId || null,
            stream: message.stream || STREAM_NAME,
            error: message.error || "Unknown error",
            retries: Number.isFinite(Number(message.retries)) ? Number(message.retries) : null,
            timestamp: Number.isFinite(Number(message.timestamp)) ? Number(message.timestamp) : null,
            task
        };
    });

/**
 * Release the in-flight lock, then either requeue for another attempt or move
 * the task to the dead-letter stream. The original stream entry is
 * acknowledged only after its replacement (or DLQ entry) has been written.
 */
const handleTaskFailure = async ({
    redisClient,
    publish,
    id,
    task,
    error,
    forceDlq = false,
    onDlq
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

    const errorMessage = error?.message || "Max retries exceeded";

    await redisClient.xAdd(
        DLQ_STREAM,
        "*",
        {
            originalId: id,
            stream: STREAM_NAME,
            task: JSON.stringify(task ?? {}),
            error: errorMessage,
            retries: String(retries),
            timestamp: String(Date.now())
        },
        {
            TRIM: {
                strategy: "MAXLEN",
                threshold: DLQ_MAX_LENGTH
            }
        }
    );

    if (typeof onDlq === "function") {
        try {
            onDlq({ stream: STREAM_NAME, dlqStream: DLQ_STREAM, id, task, error: errorMessage });
        } catch {
            // Metric/alerting hooks must never break the DLQ write.
        }
    }

    await redisClient.xAck(STREAM_NAME, GROUP_NAME, id);
    return { action: "dlq", dlqStream: DLQ_STREAM };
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
    DLQ_STREAM,
    DLQ_MAX_LENGTH,
    MAX_RETRIES,
    LOCK_TTL_SECONDS,
    RECOVERY_MIN_IDLE_MS,
    RECOVERY_INTERVAL_MS,
    RECOVERY_BATCH_SIZE,
    lockKey,
    buildRetryTask,
    parseDlqEntries,
    handleTaskFailure,
    parseClaimedMessages,
    claimStalledTasks
};
