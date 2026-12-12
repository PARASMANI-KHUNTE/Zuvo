const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { models } = require("@zuvo/shared");
const { filterVisibleFeedItems } = require("../services/feed/src/filterFeedItems");
const { buildRankCandidates } = require("../services/feed/src/utils/rankFeed");

test("Issue #105: Relationship schema tracks muted flag alongside follow/block status", () => {
    const Relationship = models.Relationship();
    assert.ok(Relationship.schema.path("muted"));
    assert.equal(Relationship.schema.path("muted").instance, "Boolean");
});

test("Issue #105: filterVisibleFeedItems removes flagged_hidden, draft, deleted, and blocked authors", async () => {
    const Post = {
        find: () => ({
            select: () => ({
                lean: async () => [{ _id: "aaaaaaaaaaaaaaaaaaaaaaaa" }]
            })
        })
    };
    const HiddenPost = {
        find: () => ({
            select: () => ({
                lean: async () => []
            })
        })
    };
    const Relationship = {
        find: () => ({
            select: () => ({
                lean: async () => [{ follower: "u1", following: "blockedAuthor" }]
            })
        })
    };
    const items = [
        { _id: "aaaaaaaaaaaaaaaaaaaaaaaa", author: { _id: "okAuthor" } },
        { _id: "bbbbbbbbbbbbbbbbbbbbbbbb", author: { _id: "blockedAuthor" } },
        { _id: "cccccccccccccccccccccccc", author: { _id: "okAuthor" } }
    ];
    const visible = await filterVisibleFeedItems({ items, userId: "u1", Post, HiddenPost, Relationship });
    assert.deepEqual(visible.map(i => i._id), ["cccccccccccccccccccccccc"]);
});

test("Issue #105: buildRankCandidates includes Redis dwell scores", () => {
    const candidates = buildRankCandidates(
        [{ _id: "p1", tags: ["tech"], likesCount: 1, commentsCount: 0 }],
        [],
        { p1: 5000 }
    );
    assert.ok(candidates[0].dwellScore > 0);
});

test("Issue #105: interactions controller has no duplicate handler exports", () => {
    const src = fs.readFileSync(
        path.join(__dirname, "../services/interactions/src/controllers/interactions.js"),
        "utf8"
    );
    assert.equal((src.match(/exports\.toggleMuteUser\s*=/g) || []).length, 1);
    assert.equal((src.match(/exports\.reportContent\s*=/g) || []).length, 1);
});

test("Issue #105: realtime guards chat:typing against non-object payloads", () => {
    const src = fs.readFileSync(path.join(__dirname, "../services/realtime/server.js"), "utf8");
    assert.match(src, /chat:typing[\s\S]*if\s*\(!data\s*\|\|\s*typeof data !== "object"\)/);
    assert.match(src, /subscribe\("chat_messages"/);
});
