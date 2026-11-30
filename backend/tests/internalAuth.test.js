const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert");
const http = require("http");
const { requireInternalToken } = require("../shared/domain/auth");
const { InternalServiceClient } = require("../shared/infra/internalServices");

describe("Internal Service Authentication", () => {
    const originalToken = process.env.INTERNAL_SERVICE_TOKEN;
    const originalAuthUrl = process.env.AUTH_INTERNAL_URL;

    afterEach(() => {
        if (originalToken === undefined) delete process.env.INTERNAL_SERVICE_TOKEN;
        else process.env.INTERNAL_SERVICE_TOKEN = originalToken;
        if (originalAuthUrl === undefined) delete process.env.AUTH_INTERNAL_URL;
        else process.env.AUTH_INTERNAL_URL = originalAuthUrl;
    });

    const runMiddleware = (headers) => {
        const result = { status: null, body: null, nextCalled: false };
        const res = {
            status: (code) => {
                result.status = code;
                return { json: (body) => { result.body = body; } };
            }
        };

        requireInternalToken({ headers }, res, () => { result.nextCalled = true; });
        return result;
    };

    it("rejects requests without the internal token", () => {
        process.env.INTERNAL_SERVICE_TOKEN = "test-internal-token";

        const result = runMiddleware({});

        assert.strictEqual(result.nextCalled, false);
        assert.strictEqual(result.status, 401);
        assert.strictEqual(result.body.success, false);
    });

    it("rejects an incorrect internal token", () => {
        process.env.INTERNAL_SERVICE_TOKEN = "test-internal-token";

        const result = runMiddleware({ "x-internal-token": "wrong-token" });

        assert.strictEqual(result.nextCalled, false);
        assert.strictEqual(result.status, 401);
    });

    it("allows the correct internal token", () => {
        process.env.INTERNAL_SERVICE_TOKEN = "test-internal-token";

        const result = runMiddleware({ "x-internal-token": "test-internal-token" });

        assert.strictEqual(result.nextCalled, true);
        assert.strictEqual(result.status, null);
    });

    it("fails closed when no internal token is configured", () => {
        delete process.env.INTERNAL_SERVICE_TOKEN;

        const result = runMiddleware({ "x-internal-token": "test-internal-token" });

        assert.strictEqual(result.nextCalled, false);
        assert.strictEqual(result.status, 503);
    });

    it("sends the shared token on internal HTTP calls", async () => {
        process.env.INTERNAL_SERVICE_TOKEN = "test-internal-token";

        let receivedHeaders = null;
        const server = http.createServer((req, res) => {
            receivedHeaders = req.headers;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ data: { id: "user-1", name: "Test User" } }));
        });

        await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
        process.env.AUTH_INTERNAL_URL = `http://127.0.0.1:${server.address().port}`;

        try {
            const client = new InternalServiceClient();
            await client.getUserProfile("user-1");

            assert.strictEqual(receivedHeaders["x-internal-token"], "test-internal-token");
        } finally {
            await new Promise(resolve => server.close(resolve));
        }
    });
});
