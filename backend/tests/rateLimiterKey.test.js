const test = require("node:test");
const assert = require("node:assert/strict");
const { buildRateLimitKey } = require("../shared/domain/rateLimiter");

test("buildRateLimitKey strips query strings to prevent cache-busting rate limit bypass", () => {
    const k1 = buildRateLimitKey({ ip: "10.0.0.1", baseUrl: "/api/v1/auth", path: "/login", originalUrl: "/api/v1/auth/login?cb=1" });
    const k2 = buildRateLimitKey({ ip: "10.0.0.1", baseUrl: "/api/v1/auth", path: "/login", originalUrl: "/api/v1/auth/login?cb=999" });
    assert.equal(k1, "ratelimit:10.0.0.1:/api/v1/auth/login");
    assert.equal(k1, k2);
});
