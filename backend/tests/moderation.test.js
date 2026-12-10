const test = require("node:test");
const assert = require("node:assert/strict");
const Post = require("../shared/domain/models/Post");

test("Post schema defines moderationStatus enum and moderationScore", () => {
    const statusPath = Post.schema.path("moderationStatus");
    assert.ok(statusPath, "moderationStatus path should exist");
    assert.deepEqual(statusPath.enumValues, ["approved", "needs_review", "flagged_hidden"]);
    assert.ok(Post.schema.path("moderationScore"), "moderationScore path should exist");
});
