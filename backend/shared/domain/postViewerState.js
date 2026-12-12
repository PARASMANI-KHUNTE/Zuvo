const models = require("./models");
const logger = require("../infra/logger");

/**
 * Enrich a list of posts with `isLiked` and `isSaved` booleans for the current viewer.
 */
async function attachPostViewerState(posts, viewerId, injectedModels = {}) {
    if (!Array.isArray(posts) || posts.length === 0) return [];

    const viewer = viewerId ? viewerId.toString() : "";
    if (!viewer) {
        return posts.map(post => ({
            ...post,
            isLiked: Boolean(post?.isLiked),
            isSaved: Boolean(post?.isSaved)
        }));
    }

    const usingInjected = Boolean(injectedModels.Like || injectedModels.SavedPost);
    const postIds = posts
        .map(post => (post?._id || post?.id || "").toString())
        .filter(id => (usingInjected ? Boolean(id) : /^[0-9a-fA-F]{24}$/.test(id)));

    if (postIds.length === 0) {
        return posts.map(post => ({
            ...post,
            isLiked: Boolean(post?.isLiked),
            isSaved: Boolean(post?.isSaved)
        }));
    }

    try {
        const Like = injectedModels.Like || models.Like();
        const SavedPost = injectedModels.SavedPost || models.SavedPost();

        const [likes, saves] = await Promise.all([
            Like.find({ user: viewer, post: { $in: postIds }, action: "like" })
                .select("post")
                .lean(),
            SavedPost.find({ user: viewer, post: { $in: postIds } })
                .select("post")
                .lean()
        ]);

        const likedIds = new Set((likes || []).map(item => item.post?.toString()).filter(Boolean));
        const savedIds = new Set((saves || []).map(item => item.post?.toString()).filter(Boolean));

        return posts.map(post => {
            const pid = (post?._id || post?.id || "").toString();
            return {
                ...post,
                isLiked: likedIds.has(pid),
                isSaved: savedIds.has(pid)
            };
        });
    } catch (err) {
        logger.warn(`attachPostViewerState failed gracefully: ${err.message}`);
        return posts.map(post => ({
            ...post,
            isLiked: Boolean(post?.isLiked),
            isSaved: Boolean(post?.isSaved)
        }));
    }
}

module.exports = attachPostViewerState;
