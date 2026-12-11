const test = require("node:test");
const assert = require("node:assert/strict");
const { escapeRegex } = require("../shared/utils/regex");

test("escapeRegex neutralizes regex metacharacters without throwing", () => {
    const raw = "hello [world] (test).*+?^${}|\\";
    const escaped = escapeRegex(raw);
    const re = new RegExp(escaped, "i");
    assert.equal(re.test(raw), true);
    assert.equal(re.test("hello world test"), false);
});
