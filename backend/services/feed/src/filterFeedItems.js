const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

const itemId = (item) => {
    const value = item && (item._id || item.id);
    return value ? value.toString() : null;
};

/**
 * Remove cached posts the user has hidden or that were deleted after fan-out.
 * Cached feed lists are long-lived, so visibility must be checked on read.
 */
const filterVisibleFeedItems = async ({ items, userId, Post, HiddenPost }) => {
    if (!items || items.length === 0) return [];

    const ids = items.map(itemId).filter(id => id && OBJECT_ID_PATTERN.test(id));

    const [hidden, deleted] = await Promise.all([
        HiddenPost.find({ user: userId, post: { $in: ids } }).select("post").lean(),
        Post.find({ _id: { $in: ids }, isDeleted: true }).select("_id").lean()
    ]);

    const blocked = new Set([
        ...hidden.map(record => record.post.toString()),
        ...deleted.map(post => post._id.toString())
    ]);

    return items.filter(item => !blocked.has(itemId(item)));
};

module.exports = { filterVisibleFeedItems };
