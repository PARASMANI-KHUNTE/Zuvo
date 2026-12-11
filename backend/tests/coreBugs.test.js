const test = require("node:test");
const assert = require("node:assert/strict");
const { authorize } = require("../shared/domain/auth");
const { InternalServiceClient } = require("../shared/infra/internalServices");
const { asyncLocalStorage } = require("../shared/infra/requestTrace");

test("authorize returns 401 when req.user is missing instead of throwing TypeError", () => {
    const middleware = authorize("admin");
    let statusCode = null;
    let body = null;
    const res = {
        status(code) {
            statusCode = code;
            return this;
        },
        json(payload) {
            body = payload;
            return this;
        }
    };
    middleware({}, res, () => {
        throw new Error("next() should not be called");
    });
    assert.equal(statusCode, 401);
    assert.equal(body.success, false);
});

test("InternalServiceClient.authBaseUrl defaults to port 8000 and callAiMl reads plain requestTrace store", async () => {
    const prevAuth = process.env.AUTH_INTERNAL_URL;
    const prevAuthSvc = process.env.AUTH_SERVICE_URL;
    const prevAi = process.env.AI_ML_INTERNAL_URL;
    delete process.env.AUTH_INTERNAL_URL;
    delete process.env.AUTH_SERVICE_URL;
    process.env.AI_ML_INTERNAL_URL = "http://127.0.0.1:59999";

    try {
        const client = new InternalServiceClient();
        assert.equal(client.authBaseUrl, "http://127.0.0.1:8000");

        const fallback = { ok: false };
        const result = await asyncLocalStorage.run({ requestId: "trace-plain-obj" }, () =>
            client.callAiMl("/internal/ai/summarize", { content: "test" }, fallback)
        );
        assert.deepEqual(result, fallback);
    } finally {
        if (prevAuth !== undefined) process.env.AUTH_INTERNAL_URL = prevAuth;
        if (prevAuthSvc !== undefined) process.env.AUTH_SERVICE_URL = prevAuthSvc;
        if (prevAi === undefined) delete process.env.AI_ML_INTERNAL_URL;
        else process.env.AI_ML_INTERNAL_URL = prevAi;
    }
});
