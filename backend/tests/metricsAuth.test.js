const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert");
const requireMetricsAuth = require("../gateway/src/middleware/metricsAuth");

describe("Gateway Metrics Authentication", () => {
    const originalSecret = process.env.METRICS_SECRET;

    beforeEach(() => {
        process.env.METRICS_SECRET = "test-metrics-secret";
    });

    afterEach(() => {
        if (originalSecret === undefined) {
            delete process.env.METRICS_SECRET;
        } else {
            process.env.METRICS_SECRET = originalSecret;
        }
    });

    const runMiddleware = (headers) => {
        const req = { headers };
        const result = { status: null, body: null, nextCalled: false };
        const res = {
            status: (code) => {
                result.status = code;
                return {
                    json: (body) => { result.body = body; }
                };
            }
        };

        requireMetricsAuth(req, res, () => { result.nextCalled = true; });
        return result;
    };

    it("rejects requests without a bearer token", () => {
        const result = runMiddleware({});

        assert.strictEqual(result.nextCalled, false);
        assert.strictEqual(result.status, 401);
        assert.strictEqual(result.body.success, false);
    });

    it("rejects an incorrect bearer token", () => {
        const result = runMiddleware({ authorization: "Bearer wrong-token" });

        assert.strictEqual(result.nextCalled, false);
        assert.strictEqual(result.status, 401);
    });

    it("allows the correct bearer token", () => {
        const result = runMiddleware({ authorization: "Bearer test-metrics-secret" });

        assert.strictEqual(result.nextCalled, true);
        assert.strictEqual(result.status, null);
    });

    it("fails closed when METRICS_SECRET is not configured", () => {
        delete process.env.METRICS_SECRET;

        const result = runMiddleware({ authorization: "Bearer test-metrics-secret" });

        assert.strictEqual(result.nextCalled, false);
        assert.strictEqual(result.status, 503);
    });
});
