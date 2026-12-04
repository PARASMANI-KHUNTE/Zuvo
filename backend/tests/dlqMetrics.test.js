const { describe, it } = require("node:test");
const assert = require("node:assert");

const { register, streamDlqTotal } = require("../shared/infra/metrics");

describe("DLQ Metrics", () => {
    it("exposes stream_dlq_total labelled by the source stream", async () => {
        streamDlqTotal.labels("zuvo_tasks").inc();

        const output = await register.metrics();

        assert.match(output, /stream_dlq_total\{stream="zuvo_tasks"\} 1/);
    });
});
