const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

const itemId = (item) => {
    const value = item && (item._id || item.id);
    return value ? value.toString() : null;
};

/**
 * Remove cached posts the user has hidden, or that were deleted / hidden by
 * moderation after fan-out, or authored by blocked/muted accounts.
 */
const filterVisibleFeedItems = async ({ items, userId, Post, HiddenPost, Relationship = null, Community = null, CommunityMember = null }) => {
    if (!items || items.length === 0) return [];

    const ids = items.map(itemId).filter(id => id && OBJECT_ID_PATTERN.test(id));

    const queries = [
        HiddenPost.find({ user: userId, post: { $in: ids } }).select("post").lean(),
        Post.find({
            _id: { $in: ids },
            $or: [
                { isDeleted: true },
                { status: { $ne: "published" } },
                { moderationStatus: "flagged_hidden" }
            ]
        }).select("_id").lean()
    ];
    if (Relationship && userId) {
        queries.push(
            Relationship.find({
                $or: [
                    { follower: userId, $or: [{ status: { $in: ["blocked", "muted"] } }, { muted: true }] },
                    { following: userId, status: "blocked" }
                ]
            }).select("follower following").lean()
        );
    }

    const [hidden, invalidPosts, relRows = []] = await Promise.all(queries);

    const communityIds = [...new Set(items.map(i => i?.communityId?.toString()).filter(id => id && OBJECT_ID_PATTERN.test(id)))];
    let hiddenCommunityIds = new Set();
    if (communityIds.length > 0 && Community && CommunityMember) {
        const privateComs = await Community.find({ _id: { $in: communityIds }, visibility: "private" }).select("_id").lean();
        if (privateComs.length > 0) {
            const privateIds = privateComs.map(c => c._id.toString());
            const allowedRows = userId
                ? await CommunityMember.find({ communityId: { $in: privateIds }, userId, status: "ACTIVE" }).select("communityId").lean()
                : [];
            const allowedSet = new Set((allowedRows || []).map(m => m.communityId.toString()));
            hiddenCommunityIds = new Set(privateIds.filter(id => !allowedSet.has(id)));
        }
    }

    const blockedPosts = new Set([
        ...(hidden || []).map(record => record.post.toString()),
        ...(invalidPosts || []).map(post => post._id.toString())
    ]);
    const blockedAuthors = new Set(
        (relRows || []).map(r => (r.follower.toString() === userId.toString() ? r.following : r.follower).toString())
    );

    return items.filter(item => {
        if (blockedPosts.has(itemId(item))) return false;
        const authorId = item?.author?._id || item?.author?.id || item?.author;
        if (authorId && blockedAuthors.has(authorId.toString())) return false;
        if (item?.communityId && hiddenCommunityIds.has(item.communityId.toString())) return false;
        return true;
    });
};

module.exports = { filterVisibleFeedItems };
