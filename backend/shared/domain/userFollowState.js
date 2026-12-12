const models = require("./models");
const logger = require("../infra/logger");

/**
 * Enrich user objects with `isFollowing` and `followStatus` ("following" | "requested" | "none")
 * for an authenticated viewer.
 */
async function attachViewerFollowStatus(users, viewerId, injectedModels = {}) {
    if (!Array.isArray(users) || users.length === 0) return [];

    const viewer = viewerId ? viewerId.toString() : "";
    if (!viewer) {
        return users.map(u => ({
            ...u,
            isFollowing: Boolean(u?.isFollowing),
            followStatus: u?.followStatus || (u?.isFollowing ? "following" : "none")
        }));
    }

    const usingInjected = Boolean(injectedModels.Relationship);
    const targetIds = [...new Set(
        users
            .map(u => (u?._id || u?.id || "").toString())
            .filter(id => (usingInjected ? Boolean(id) : /^[0-9a-fA-F]{24}$/.test(id)))
    )];

    if (targetIds.length === 0) {
        return users.map(u => ({
            ...u,
            isFollowing: Boolean(u?.isFollowing),
            followStatus: u?.followStatus || (u?.isFollowing ? "following" : "none")
        }));
    }

    try {
        const Relationship = injectedModels.Relationship || models.Relationship();
        const rows = await Relationship.find({
            follower: viewer,
            following: { $in: targetIds },
            status: { $in: ["following", "requested"] }
        })
            .select("following status")
            .lean();

        const statusMap = new Map(
            (rows || []).map(r => [r.following?.toString(), r.status])
        );

        return users.map(u => {
            const uid = (u?._id || u?.id || "").toString();
            const status = statusMap.get(uid) || "none";
            return {
                ...u,
                isFollowing: status === "following",
                followStatus: status
            };
        });
    } catch (err) {
        logger.warn(`attachViewerFollowStatus failed gracefully: ${err.message}`);
        return users.map(u => ({
            ...u,
            isFollowing: Boolean(u?.isFollowing),
            followStatus: u?.followStatus || (u?.isFollowing ? "following" : "none")
        }));
    }
}

module.exports = attachViewerFollowStatus;
