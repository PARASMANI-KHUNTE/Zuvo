const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { mountMetrics } = require("../shared/infra/metrics");

test("mountMetrics registers GET /metrics route with callable handlers", () => {
    const routes = [];
    const mockApp = {
        get(path, ...handlers) {
            routes.push({ path, handlers });
        }
    };
    mountMetrics(mockApp);
    assert.equal(routes.length, 1);
    assert.equal(routes[0].path, "/metrics");
    assert.equal(routes[0].handlers.length, 2);
    for (const handler of routes[0].handlers) {
        assert.equal(typeof handler, "function");
    }
});

test("mountMetrics mounts on a real Express 5 app without throwing", () => {
    const app = express();
    assert.doesNotThrow(() => mountMetrics(app));
});
