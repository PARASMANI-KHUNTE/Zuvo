function buildRankCandidates(posts = [], followingIds = [], dwellByPost = {}) {
    const followingSet = new Set(followingIds.map(id => String(id)));
    const now = Date.now();
    return posts.map(post => {
        const createdMs = post.createdAt ? new Date(post.createdAt).getTime() : now;
        const ageHours = Math.max(0, (now - createdMs) / (1000 * 60 * 60));
        const authorId = post.author?._id || post.author?.id || post.author;
        const id = (post._id || post.id).toString();
        const dwellMs = Number(dwellByPost[id]) || 0;
        return {
            id,
            tags: Array.isArray(post.tags) ? post.tags : [],
            likesCount: Number(post.likesCount) || 0,
            commentsCount: Number(post.commentsCount) || 0,
            ageHours: Number(ageHours.toFixed(2)),
            authorAffinity: authorId && followingSet.has(String(authorId)) ? 1.0 : 0.0,
            dwellScore: Number(Math.log1p(Math.max(0, dwellMs / 1000)).toFixed(3))
        };
    });
}

function applyRankedOrder(posts = [], rankedScores = []) {
    if (!Array.isArray(rankedScores) || rankedScores.length === 0) {
        return posts;
    }
    const rankIndex = new Map();
    rankedScores.forEach((item, idx) => {
        if (item?.id) rankIndex.set(String(item.id), idx);
    });
    return [...posts].sort((a, b) => {
        const ia = rankIndex.has((a._id || a.id).toString()) ? rankIndex.get((a._id || a.id).toString()) : Number.MAX_SAFE_INTEGER;
        const ib = rankIndex.has((b._id || b.id).toString()) ? rankIndex.get((b._id || b.id).toString()) : Number.MAX_SAFE_INTEGER;
        return ia - ib;
    });
}

module.exports = { buildRankCandidates, applyRankedOrder };
