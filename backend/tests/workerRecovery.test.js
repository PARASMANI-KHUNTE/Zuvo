const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
    STREAM_NAME,
    GROUP_NAME,
    DLQ_STREAM,
    DLQ_MAX_LENGTH,
    MAX_RETRIES,
    RECOVERY_MIN_IDLE_MS,
    lockKey,
    buildRetryTask,
    parseDlqEntries,
    handleTaskFailure,
    parseClaimedMessages,
    claimStalledTasks
} = require("../services/worker/src/taskRecovery");

const createRedis = () => {
    const calls = [];
    return {
        calls,
        del: async (key) => calls.push({ op: "del", key }),
        xAck: async (stream, group, id) => calls.push({ op: "ack", stream, group, id }),
        xAdd: async (stream, id, fields, options) => calls.push({ op: "dlq", stream, id, fields, options })
    };
};

describe("Worker Failure Recovery", () => {
    it("releases the lock, requeues the task, then acknowledges the original", async () => {
        const redisClient = createRedis();
        const published = [];
        const task = { type: "FEED_FANOUT", retries: 2, correlationId: "request-123" };

        const result = await handleTaskFailure({
            redisClient,
            publish: async (stream, payload) => published.push({ stream, payload }),
            id: "10-0",
            task,
            error: new Error("transient failure")
        });

        assert.strictEqual(result.action, "retry");
        assert.deepStrictEqual(redisClient.calls[0], { op: "del", key: lockKey("10-0") });
        assert.strictEqual(published.length, 1);
        assert.strictEqual(published[0].stream, STREAM_NAME);
        assert.strictEqual(published[0].payload.retries, 2);
        assert.strictEqual(published[0].payload.retryOf, "10-0");
        assert.deepStrictEqual(redisClient.calls[1], {
            op: "ack",
            stream: STREAM_NAME,
            group: GROUP_NAME,
            id: "10-0"
        });
        assert.strictEqual(redisClient.calls.some(call => call.op === "dlq"), false);
    });

    it("moves exhausted tasks to the dead-letter stream and acknowledges them", async () => {
        const redisClient = createRedis();
        let published = false;
        const task = { type: "SAVE_CHAT_MESSAGE", retries: MAX_RETRIES + 1 };

        const result = await handleTaskFailure({
            redisClient,
            publish: async () => { published = true; },
            id: "11-0",
            task,
            error: new Error("Max retries exceeded")
        });

        assert.strictEqual(result.action, "dlq");
        assert.strictEqual(result.dlqStream, DLQ_STREAM);
        assert.strictEqual(published, false);

        const dlqCall = redisClient.calls.find(call => call.op === "dlq");
        assert.strictEqual(dlqCall.stream, DLQ_STREAM);
        assert.strictEqual(dlqCall.fields.originalId, "11-0");
        assert.strictEqual(dlqCall.fields.stream, STREAM_NAME);
        assert.strictEqual(dlqCall.fields.error, "Max retries exceeded");
        assert.strictEqual(dlqCall.fields.retries, String(MAX_RETRIES + 1));
        assert.deepStrictEqual(JSON.parse(dlqCall.fields.task), task);
        assert.strictEqual(dlqCall.options.TRIM.strategy, "MAXLEN");
        assert.strictEqual(dlqCall.options.TRIM.threshold, DLQ_MAX_LENGTH);
        assert.strictEqual(redisClient.calls.some(call => call.op === "ack"), true);
    });

    it("sends malformed messages directly to the dead-letter stream", async () => {
        const redisClient = createRedis();
        let published = false;

        await handleTaskFailure({
            redisClient,
            publish: async () => { published = true; },
            id: "12-0",
            task: { raw: "not-json" },
            error: new Error("Unexpected token"),
            forceDlq: true
        });

        assert.strictEqual(published, false);
        assert.strictEqual(redisClient.calls.some(call => call.op === "dlq"), true);
    });

    it("notifies the DLQ metric hook after a successful write", async () => {
        const redisClient = createRedis();
        let hookPayload;

        await handleTaskFailure({
            redisClient,
            publish: async () => {},
            id: "12-1",
            task: { type: "EMAIL_SEND" },
            error: new Error("SMTP down"),
            forceDlq: true,
            onDlq: (payload) => { hookPayload = payload; }
        });

        assert.strictEqual(hookPayload.stream, STREAM_NAME);
        assert.strictEqual(hookPayload.dlqStream, DLQ_STREAM);
        assert.strictEqual(hookPayload.error, "SMTP down");
    });

    it("builds a retry payload without double-incrementing retries", () => {
        const task = { type: "NOTIFICATION", retries: 3 };
        const retry = buildRetryTask(task, "13-0");

        assert.strictEqual(retry.retries, 3);
        assert.strictEqual(retry.retryOf, "13-0");
        assert.strictEqual(retry.correlationId, "req_13-0");
    });

    it("normalizes XAUTOCLAIM replies", () => {
        const parsed = parseClaimedMessages({
            nextId: "14-0",
            messages: [
                { id: "13-0", message: { data: "payload" } },
                null
            ]
        });

        assert.strictEqual(parsed.nextId, "14-0");
        assert.deepStrictEqual(parsed.messages, [{ id: "13-0", data: { data: "payload" } }]);
    });

    it("claims stalled messages with the configured idle threshold", async () => {
        let received;
        const redisClient = {
            xAutoClaim: async (...args) => {
                received = args;
                return { nextId: "0-0", messages: [] };
            }
        };

        const result = await claimStalledTasks(redisClient, "worker_test", "0-0");

        assert.deepStrictEqual(received.slice(0, 5), [
            STREAM_NAME,
            GROUP_NAME,
            "worker_test",
            RECOVERY_MIN_IDLE_MS,
            "0-0"
        ]);
        assert.deepStrictEqual(result.messages, []);
    });
});

describe("Dead-letter stream parsing", () => {
    it("parses stored tasks and numeric metadata", () => {
        const parsed = parseDlqEntries([
            {
                id: "1700000000000-0",
                message: {
                    originalId: "1699999999999-0",
                    stream: STREAM_NAME,
                    task: JSON.stringify({ type: "EMAIL_SEND", to: "user@example.com" }),
                    error: "SMTP timeout",
                    retries: "3",
                    timestamp: "1700000000000"
                }
            }
        ]);

        assert.deepStrictEqual(parsed[0], {
            id: "1700000000000-0",
            originalId: "1699999999999-0",
            stream: STREAM_NAME,
            error: "SMTP timeout",
            retries: 3,
            timestamp: 1700000000000,
            task: { type: "EMAIL_SEND", to: "user@example.com" }
        });
    });

    it("keeps unparseable task payloads and applies safe defaults", () => {
        const parsed = parseDlqEntries([
            {
                id: "2-0",
                message: {
                    originalId: "1-0",
                    task: "not-json",
                    error: "Bad payload"
                }
            },
            null
        ]);

        assert.strictEqual(parsed.length, 1);
        assert.strictEqual(parsed[0].task, "not-json");
        assert.strictEqual(parsed[0].stream, STREAM_NAME);
        assert.strictEqual(parsed[0].retries, null);
        assert.strictEqual(parsed[0].timestamp, null);
    });

    it("returns an empty list when the DLQ has no entries", () => {
        assert.deepStrictEqual(parseDlqEntries([]), []);
        assert.deepStrictEqual(parseDlqEntries(undefined), []);
    });
});
