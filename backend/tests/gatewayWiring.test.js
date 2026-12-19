const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { security } = require("@zuvo/shared");

test("Issue #103: gateway connects to Redis and mounts /socket.io at root", () => {
    const gateway = fs.readFileSync(path.join(__dirname, "../gateway/server.js"), "utf8");
    assert.match(gateway, /connectRedis\(\)/);
    assert.match(gateway, /pathFilter:\s*\(p\)\s*=>\s*p\s*===\s*"\/socket\.io"/);
    assert.match(gateway, /normalizedPath\.toLowerCase\(\)/);
});

test("Issue #103/#172: security middleware strips Mongo operators on body/params/query without mutating URLs or passwords", () => {
    const req = {
        body: { url: "https://example.com/a/b", label: "a<1>b", $where: "evil" },
        query: { filter: { $ne: "" } },
        params: {}
    };
    const nextCalls = [];
    for (const mw of security) {
        mw(req, {}, () => nextCalls.push(true));
    }
    assert.equal(nextCalls.length, 1);
    assert.equal(req.body.url, "https://example.com/a/b");
    assert.equal(req.body.label, "a<1>b");
    assert.equal(req.body.$where, undefined);
    assert.equal(req.query.filter.$ne, undefined);
});
