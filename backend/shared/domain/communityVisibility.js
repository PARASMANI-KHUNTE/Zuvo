const models = require("./models");

const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;

/**
 * Returns the list of private community ObjectId strings that `viewerId`
 * is NOT an active member of (admins see all).
 */
async function getHiddenPrivateCommunityIds(viewerId = null, { isAdmin = false, deps = {} } = {}) {
    if (isAdmin) return [];
    const Community = deps.Community || models.Community();
    const CommunityMember = deps.CommunityMember || models.CommunityMember();

    const privateCommunities = await Community.find({
        visibility: "private",
        isDeleted: { $ne: true },
    })
        .select("_id")
        .lean();

    if (!Array.isArray(privateCommunities) || privateCommunities.length === 0) {
        return [];
    }

    const privateIds = privateCommunities.map((c) => c._id.toString());
    if (!viewerId || !OBJECT_ID_RE.test(String(viewerId))) {
        return privateIds;
    }

    const memberships = await CommunityMember.find({
        communityId: { $in: privateIds },
        userId: String(viewerId),
        status: "ACTIVE",
    })
        .select("communityId")
        .lean();

    const allowed = new Set((memberships || []).map((m) => m.communityId.toString()));
    return privateIds.filter((id) => !allowed.has(id));
}

/**
 * Returns true if the viewer may view content belonging to `communityId`.
 * Non-community content (null/undefined) is always accessible.
 */
async function canAccessCommunityContent(communityId, viewerId = null, { isAdmin = false, deps = {} } = {}) {
    if (!communityId || isAdmin) return true;
    const Community = deps.Community || models.Community();
    const CommunityMember = deps.CommunityMember || models.CommunityMember();

    const community = await Community.findById(communityId).select("visibility").lean();
    if (!community || community.visibility !== "private") {
        return true;
    }
    if (!viewerId || !OBJECT_ID_RE.test(String(viewerId))) {
        return false;
    }
    const isMember = await CommunityMember.exists({
        communityId,
        userId: String(viewerId),
        status: "ACTIVE",
    });
    return Boolean(isMember);
}

module.exports = {
    getHiddenPrivateCommunityIds,
    canAccessCommunityContent,
};
