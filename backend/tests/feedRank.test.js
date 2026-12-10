const test = require("node:test");
const assert = require("node:assert/strict");
const { buildRankCandidates, applyRankedOrder } = require("../services/feed/src/utils/rankFeed");

test("buildRankCandidates sets authorAffinity for followed authors and applyRankedOrder sorts posts", () => {
    const posts = [
        { _id: "p1", author: "u1", tags: ["cooking"], likesCount: 2, commentsCount: 0, createdAt: new Date() },
        { _id: "p2", author: "u2", tags: ["ai"], likesCount: 10, commentsCount: 3, createdAt: new Date() },
    ];
    const candidates = buildRankCandidates(posts, ["u2"]);
    assert.equal(candidates[0].authorAffinity, 0);
    assert.equal(candidates[1].authorAffinity, 1);

    const ordered = applyRankedOrder(posts, [{ id: "p2", score: 9.5 }, { id: "p1", score: 1.2 }]);
    assert.deepEqual(ordered.map(p => p._id), ["p2", "p1"]);
});
