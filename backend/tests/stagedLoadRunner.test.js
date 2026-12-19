const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { parseArgs, percentile, summarizeLatencies, buildEndpoints } = require("../load-tests/staged-load");

describe("Staged Load & Failure Test Runner (#177)", () => {
    it("parses custom stages, duration, and baseUrl cleanly", () => {
        const opts = parseArgs([
            "--base-url=http://127.0.0.1:5000/",
            "--stages=10,25,50,100",
            "--duration=5",
            "--json",
        ]);
        assert.equal(opts.baseUrl, "http://127.0.0.1:5000");
        assert.deepEqual(opts.stages, [10, 25, 50, 100]);
        assert.equal(opts.durationSec, 5);
        assert.equal(opts.json, true);
    });

    it("computes accurate latency percentiles and summaries", () => {
        const summary = summarizeLatencies([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
        assert.equal(summary.min, 10);
        assert.equal(summary.max, 100);
        assert.equal(summary.p50, 50);
        assert.equal(summary.p95, 100);
        assert.equal(percentile([], 95), 0);
    });

    it("includes authenticated feed/stories/unread endpoints only when a JWT is provided and mixed adds writes", () => {
        const publicEps = buildEndpoints("http://localhost:5000", null);
        assert.ok(!publicEps.some((e) => e.name === "feed"));
        assert.ok(publicEps.some((e) => e.name === "explore"));
        assert.ok(publicEps.some((e) => e.name === "marketplace"));

        const authEps = buildEndpoints("http://localhost:5000", "jwt-token");
        assert.ok(authEps.some((e) => e.name === "feed"));
        assert.ok(authEps.some((e) => e.name === "stories"));
        assert.ok(authEps.some((e) => e.name === "unread"));
        assert.ok(!authEps.some((e) => e.name === "events_batch"));

        const mixedEps = buildEndpoints("http://localhost:5000", "jwt-token", "mixed");
        assert.ok(mixedEps.some((e) => e.name === "events_batch"));
        assert.ok(mixedEps.some((e) => e.name === "feed_for_you"));
    });
});
