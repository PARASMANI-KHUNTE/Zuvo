const test = require("node:test");
const assert = require("node:assert/strict");
const { InternalServiceClient } = require("../shared/infra/internalServices");

test("InternalServiceClient.callAiMl returns fallback when ai-ml is unreachable", async () => {
    const prevUrl = process.env.AI_ML_INTERNAL_URL;
    process.env.AI_ML_INTERNAL_URL = "http://127.0.0.1:59999";
    try {
        const client = new InternalServiceClient();
        assert.equal(client.aiMlBaseUrl, "http://127.0.0.1:59999");
        const fallback = { summary: "fallback summary", isFallback: true };
        const result = await client.callAiMl("/internal/ai/summarize", { content: "hello" }, fallback, "test-req-1");
        assert.deepEqual(result, fallback);
    } finally {
        if (prevUrl === undefined) delete process.env.AI_ML_INTERNAL_URL;
        else process.env.AI_ML_INTERNAL_URL = prevUrl;
    }
});
