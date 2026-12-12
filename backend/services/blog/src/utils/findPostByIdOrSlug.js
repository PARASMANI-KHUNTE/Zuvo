const POST_FIELDS = 'title slug author tags content media createdAt likesCount commentsCount status moderationStatus moderationScore aiSummary aiTags';

/**
 * Resolve a public post identifier as an ObjectId first, then as a slug.
 * A 24-character hex slug must still resolve even though it looks like an ObjectId.
 */
const findPostByIdOrSlug = async (Post, identifier) => {
    if (/^[0-9a-fA-F]{24}$/.test(identifier)) {
        const byId = await Post.findById(identifier).select(POST_FIELDS).lean().catch(() => null);
        if (byId) return byId;
    }

    return Post.findOne({ slug: identifier }).select(POST_FIELDS).lean();
};

module.exports = { findPostByIdOrSlug, POST_FIELDS };
