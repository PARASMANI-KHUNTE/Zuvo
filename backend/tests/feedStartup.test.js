const { describe, it } = require("node:test");
const assert = require("node:assert");
const startService = require("../services/feed/src/startup");

describe("Feed Service Startup", () => {
    it("connects dependencies before starting the HTTP listener", async () => {
        const calls = [];

        await startService({
            connectDB: async () => { calls.push("db"); },
            connectRedis: async () => { calls.push("redis"); },
            listen: () => { calls.push("listen"); }
        });

        assert.deepStrictEqual(calls, ["db", "redis", "listen"]);
    });

    it("does not start the listener when a dependency fails to connect", async () => {
        let listenCalled = false;

        await assert.rejects(
            startService({
                connectDB: async () => { throw new Error("Mongo unavailable"); },
                connectRedis: async () => {},
                listen: () => { listenCalled = true; }
            }),
            /Mongo unavailable/
        );

        assert.strictEqual(listenCalled, false);
    });

    it("does not start the listener when Redis fails to connect", async () => {
        let listenCalled = false;

        await assert.rejects(
            startService({
                connectDB: async () => {},
                connectRedis: async () => { throw new Error("Redis unavailable"); },
                listen: () => { listenCalled = true; }
            }),
            /Redis unavailable/
        );

        assert.strictEqual(listenCalled, false);
    });
});
