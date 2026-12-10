const test = require("node:test");
const assert = require("node:assert/strict");
const { mergeHybridResults } = require("../services/search/src/utils/hybridSearch");

test("mergeHybridResults boosts posts appearing in both regex and semantic results", () => {
    const regexPosts = [
        { _id: "p1", title: "Alpha" },
        { _id: "p2", title: "Beta" },
    ];
    const semanticHits = [
        { id: "p2", score: 0.95 },
        { id: "p3", score: 0.85 },
    ];
    const extraMap = {
        p3: { _id: "p3", title: "Gamma" },
    };

    const merged = mergeHybridResults(regexPosts, semanticHits, extraMap, 5);
    assert.equal(merged[0]._id, "p2");
    assert.deepEqual(merged.map(p => p._id), ["p2", "p1", "p3"]);
});
