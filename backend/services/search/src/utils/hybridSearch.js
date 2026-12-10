/**
 * Merge MongoDB regex post results with Qdrant semantic search hits using
 * Reciprocal Rank Fusion (RRF).
 */
function mergeHybridResults(regexPosts = [], semanticHits = [], semanticPostsById = {}, limit = 10) {
    const k = 60;
    const scores = new Map();
    const byId = new Map();

    regexPosts.forEach((post, index) => {
        const id = (post._id || post.id).toString();
        byId.set(id, post);
        scores.set(id, (scores.get(id) || 0) + 1 / (k + index + 1));
    });

    semanticHits.forEach((hit, index) => {
        const id = String(hit.id || hit.postId || "");
        if (!id) return;
        if (!byId.has(id) && semanticPostsById[id]) {
            byId.set(id, semanticPostsById[id]);
        }
        if (byId.has(id)) {
            scores.set(id, (scores.get(id) || 0) + 1 / (k + index + 1));
        }
    });

    return Array.from(scores.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([id]) => byId.get(id));
}

module.exports = { mergeHybridResults };
