const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveMongoUri } = require("../shared/infra/database");
const { escapeRegex } = require("@zuvo/shared");

test("resolveMongoUri never appends duplicate db path when URI already specifies case-variant database name", () => {
    assert.equal(resolveMongoUri("mongodb://mongodb:27017/Zuvo", "zuvo"), "mongodb://mongodb:27017/Zuvo");
    assert.equal(resolveMongoUri("mongodb://mongodb:27017/Zuvo?retryWrites=true", "zuvo"), "mongodb://mongodb:27017/Zuvo?retryWrites=true");
    assert.equal(resolveMongoUri("mongodb://mongodb:27017", "zuvo"), "mongodb://mongodb:27017/zuvo");
    assert.equal(resolveMongoUri("mongodb://mongodb:27017/", "zuvo"), "mongodb://mongodb:27017/zuvo");
});

test("@zuvo/shared exports escapeRegex cleanly for Dockerized microservices", () => {
    assert.equal(typeof escapeRegex, "function");
    assert.equal(escapeRegex("a+b(c)"), "a\\+b\\(c\\)");
});
