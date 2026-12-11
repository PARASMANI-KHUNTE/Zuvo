const test = require("node:test");
const assert = require("node:assert/strict");
const { models } = require("../shared");

test("Safety models (Report, Relationship, Comment) expose required enums and fields", () => {
    const Report = models.Report();
    const Relationship = models.Relationship();
    const Comment = models.Comment();

    assert.deepEqual(Report.schema.path("targetType").enumValues, ["post", "comment", "user"]);
    assert.deepEqual(Report.schema.path("status").enumValues, ["pending", "reviewed", "dismissed", "action_taken"]);
    assert.ok(Relationship.schema.path("status").enumValues.includes("blocked"));
    assert.ok(Relationship.schema.path("status").enumValues.includes("muted"));
    assert.ok(Comment.schema.path("moderationStatus"));
    assert.ok(Comment.schema.path("isDeleted"));
});
