const test = require("node:test");
const assert = require("node:assert/strict");
const { InternalServiceClient } = require("../shared/infra/internalServices");

test("Smart chat replies and media alt-text fall back cleanly when ai-ml is unreachable", async () => {
    const prevUrl = process.env.AI_ML_INTERNAL_URL;
    process.env.AI_ML_INTERNAL_URL = "http://127.0.0.1:59999";
    try {
        const client = new InternalServiceClient();
        const chatFallback = { replies: ["Got it!", "Thanks!", "Sounds good!"], isFallback: true };
        const chatRes = await client.callAiMl("/internal/ai/chat-replies", { messages: ["Hello?"] }, chatFallback, "req-chat");
        assert.deepEqual(chatRes.replies, ["Got it!", "Thanks!", "Sounds good!"]);

        const altFallback = { altText: "Media attachment", isFallback: true };
        const altRes = await client.callAiMl("/internal/ai/media-alt", { url: "https://example.com/a.jpg" }, altFallback, "req-alt");
        assert.equal(altRes.altText, "Media attachment");
    } finally {
        if (prevUrl === undefined) delete process.env.AI_ML_INTERNAL_URL;
        else process.env.AI_ML_INTERNAL_URL = prevUrl;
    }
});
