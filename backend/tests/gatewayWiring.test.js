const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { security } = require("@zuvo/shared");

test("Issue #103: gateway connects to Redis and mounts /socket.io at root", () => {
    const gateway = fs.readFileSync(path.join(__dirname, "../gateway/server.js"), "utf8");
    assert.match(gateway, /connectRedis\(\)/);
    assert.match(gateway, /pathFilter:\s*\(p\)\s*=>\s*p\s*===\s*"\/socket\.io"/);
    assert.match(gateway, /req\.path\.toLowerCase\(\)/);
});

test("Issue #103: security middleware strips angle brackets and Mongo operators without mutating valid URLs", () => {
    const req = {
        body: { url: "https://example.com/a/b", bio: "<script>alert(1)</script>", $where: "evil" },
        params: {}
    };
    const nextCalls = [];
    for (const mw of security) {
        mw(req, {}, () => nextCalls.push(true));
    }
    assert.equal(nextCalls.length, 2);
    assert.equal(req.body.url, "https://example.com/a/b");
    assert.equal(req.body.bio, "&lt;script&gt;alert(1)&lt;/script&gt;");
    assert.equal(req.body.$where, undefined);
});
