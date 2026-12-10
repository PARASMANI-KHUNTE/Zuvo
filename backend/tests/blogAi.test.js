const test = require("node:test");
const assert = require("node:assert/strict");
const Post = require("../shared/domain/models/Post");

test("Post schema includes aiSummary and aiTags fields", () => {
    assert.ok(Post.schema.path("aiSummary"), "aiSummary path should exist on Post schema");
    assert.ok(Post.schema.path("aiTags"), "aiTags path should exist on Post schema");
});
