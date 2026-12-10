const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeBehaviourBatch } = require("../gateway/src/utils/behaviourEvents");

test("normalizeBehaviourBatch filters invalid event types and clamps metrics", () => {
    const batch = normalizeBehaviourBatch(
        [
            { type: "post_read_heartbeat", postId: "p1", tags: ["AI", "Node"], dwellMs: 5000, scrollPct: 120 },
            { type: "invalid_event", postId: "p2" },
            null
        ],
        "user-123"
    );
    assert.equal(batch.length, 1);
    assert.equal(batch[0].userId, "user-123");
    assert.deepEqual(batch[0].tags, ["ai", "node"]);
    assert.equal(batch[0].scrollPct, 100);
});
