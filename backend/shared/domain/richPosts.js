const models = require("./models");
const attachAuthorProfiles = require("./postAuthors");
const attachPostViewerState = require("./postViewerState");
const internalServices = require("../infra/internalServices");
const logger = require("../infra/logger");

/**
 * Hydrate quoted/reposted embedded snapshots and per-viewer poll votes onto posts.
 */
async function attachRichPostMetadata(posts, viewerId, injected = {}) {
    if (!Array.isArray(posts) || posts.length === 0) return [];

    const Post = injected.Post || models.Post();
    const PollVote = injected.PollVote || models.PollVote();
    const svc = injected.internalServices || internalServices;

    // 1. Collect referenced post IDs for quote/repost previews
    const refIds = [...new Set(
        posts
            .flatMap((p) => [p?.quotedPostId, p?.repostOfPostId])
            .filter(Boolean)
            .map((id) => id.toString())
            .filter((id) => /^[0-9a-fA-F]{24}$/.test(id))
    )];

    const refMap = new Map();
    if (refIds.length > 0) {
        try {
            const refDocs = await Post.find({
                _id: { $in: refIds },
                isDeleted: { $ne: true },
                moderationStatus: { $ne: "flagged_hidden" },
            })
                .select("title slug content postType author media tags poll createdAt")
                .lean();
            const enrichedRefs = await attachAuthorProfiles(refDocs || [], svc);
            for (const r of enrichedRefs) {
                if (r?._id) refMap.set(r._id.toString(), r);
            }
        } catch (err) {
            logger.warn(`attachRichPostMetadata ref lookup skipped: ${err.message}`);
        }
    }

    // 2. Fetch viewer's poll votes if authenticated
    const pollPostIds = viewerId
        ? posts
              .filter((p) => p?.postType === "poll" || (Array.isArray(p?.poll?.options) && p.poll.options.length > 0))
              .map((p) => (p._id || p.id || "").toString())
              .filter((id) => /^[0-9a-fA-F]{24}$/.test(id))
        : [];

    const voteMap = new Map();
    if (pollPostIds.length > 0 && viewerId) {
        try {
            const votes = await PollVote.find({
                postId: { $in: pollPostIds },
                userId: viewerId.toString(),
            })
                .select("postId optionId")
                .lean();
            for (const v of votes || []) {
                voteMap.set(v.postId.toString(), v.optionId);
            }
        } catch (err) {
            logger.warn(`attachRichPostMetadata poll vote lookup skipped: ${err.message}`);
        }
    }

    return posts.map((p) => {
        const pid = (p._id || p.id || "").toString();
        const quoted = p.quotedPostId ? refMap.get(p.quotedPostId.toString()) || null : null;
        const repostOf = p.repostOfPostId ? refMap.get(p.repostOfPostId.toString()) || null : null;
        return {
            ...p,
            postType: p.postType || "article",
            ...(quoted ? { quotedPost: quoted } : {}),
            ...(repostOf ? { repostOfPost: repostOf } : {}),
            ...(voteMap.has(pid) ? { viewerPollVote: voteMap.get(pid) } : { viewerPollVote: null }),
        };
    });
}

async function hydrateRichPosts(posts, viewerId, injected = {}) {
    const withAuthors = await attachAuthorProfiles(posts, injected.internalServices || internalServices);
    const withViewer = await attachPostViewerState(withAuthors, viewerId, injected);
    return attachRichPostMetadata(withViewer, viewerId, injected);
}

module.exports = {
    attachRichPostMetadata,
    hydrateRichPosts,
};
