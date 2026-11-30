/**
 * Enrich a list of posts with author profiles using one batched internal call
 * instead of one HTTP request per post.
 */
const attachAuthorProfiles = async (posts, client) => {
    if (!posts || posts.length === 0) return [];

    const profiles = await client.getUsersProfiles(posts.map(post => post.author));

    return posts.map((post, index) => ({
        ...post,
        author: profiles[index]
    }));
};

module.exports = attachAuthorProfiles;
