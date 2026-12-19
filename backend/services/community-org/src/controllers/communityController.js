const { asyncHandler, models, audit, richPosts, escapeRegex } = require("@zuvo/shared");

const Community = models.Community();
const CommunityMember = models.CommunityMember();
const Post = models.Post();
const User = models.User();

const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;

// @route POST /api/v1/communities
exports.createCommunity = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const { name, description, icon, banner, category, visibility = "public", rules = [], flairs = [] } = req.body || {};

    if (!name || String(name).trim().length < 2) {
        return res.status(400).json({ success: false, message: "Community name must be at least 2 characters" });
    }

    const normalizedRules = Array.isArray(rules)
        ? rules
              .filter((r) => r && String(r.title || "").trim())
              .map((r, idx) => ({
                  order: Number(r.order) || idx + 1,
                  title: String(r.title).trim().slice(0, 100),
                  description: String(r.description || "").trim().slice(0, 500),
              }))
              .slice(0, 15)
        : [];

    const community = await Community.create({
        name: String(name).trim(),
        description: String(description || "").trim(),
        icon: String(icon || "").trim(),
        banner: String(banner || "").trim(),
        category: String(category || "general").trim().slice(0, 40),
        visibility: ["public", "restricted", "private"].includes(visibility) ? visibility : "public",
        rules: normalizedRules,
        flairs: Array.isArray(flairs) ? flairs.map((f) => String(f).trim()).filter(Boolean).slice(0, 20) : [],
        ownerId: actorId,
        membersCount: 1,
    });

    await CommunityMember.create({
        communityId: community._id,
        userId: actorId,
        role: "OWNER",
        status: "ACTIVE",
    });

    await audit.logAudit({
        userId: actorId,
        action: "COMMUNITY_CREATE",
        resource: "Community",
        resourceId: community._id,
        newData: { name: community.name, slug: community.slug, visibility: community.visibility },
        ip: req.ip,
        userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
        requestId: req.requestId,
    });

    res.status(201).json({ success: true, data: community });
});

// @route GET /api/v1/communities
exports.listCommunities = asyncHandler(async (req, res) => {
    const actorId = (req.user?._id || req.user?.id || "").toString();
    const q = String(req.query.q || "").trim();
    const category = String(req.query.category || "").trim();

    let memberCommunityIds = [];
    let membershipMap = new Map();
    if (actorId) {
        const memberships = await CommunityMember.find({ userId: actorId }).lean();
        membershipMap = new Map(memberships.map((m) => [m.communityId.toString(), m]));
        memberCommunityIds = memberships.filter((m) => m.status === "ACTIVE").map((m) => m.communityId);
    }

    const filter = {
        isDeleted: { $ne: true },
        $or: [
            { visibility: { $in: ["public", "restricted"] } },
            ...(memberCommunityIds.length > 0 ? [{ _id: { $in: memberCommunityIds } }] : []),
        ],
    };

    if (category) {
        filter.category = category;
    }
    if (q) {
        const safeQ = escapeRegex(String(q).slice(0, 80));
        filter.$and = [
            {
                $or: [
                    { name: { $regex: safeQ, $options: "i" } },
                    { description: { $regex: safeQ, $options: "i" } },
                    { category: { $regex: safeQ, $options: "i" } },
                ],
            },
        ];
    }

    const communities = await Community.find(filter).sort({ membersCount: -1, createdAt: -1 }).limit(40).lean();
    const data = communities.map((c) => {
        const mem = membershipMap.get(c._id.toString());
        return {
            ...c,
            automodSettings: undefined,
            viewerMembership: mem ? { role: mem.role, status: mem.status } : null,
        };
    });

    res.status(200).json({ success: true, data });
});

// @route GET /api/v1/communities/:slugOrId
exports.getCommunity = asyncHandler(async (req, res) => {
    const { community, membership, role } = req.communityContext;
    const isMod = ["OWNER", "MODERATOR"].includes(role);
    res.status(200).json({
        success: true,
        data: {
            ...community,
            automodSettings: isMod ? community.automodSettings : undefined,
            viewerMembership: membership ? { role: membership.role, status: membership.status, mutedUntil: membership.mutedUntil } : null,
        },
    });
});

// @route PATCH /api/v1/communities/:slugOrId/settings
exports.updateCommunitySettings = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const { communityId, role } = req.communityContext;
    const { name, description, icon, banner, category, visibility, rules, flairs, automodSettings } = req.body || {};

    const updates = {};
    if (name !== undefined) updates.name = String(name).trim().slice(0, 60);
    if (description !== undefined) updates.description = String(description).trim().slice(0, 1000);
    if (icon !== undefined) updates.icon = String(icon).trim();
    if (banner !== undefined) updates.banner = String(banner).trim();
    if (category !== undefined) updates.category = String(category).trim().slice(0, 40);
    if (visibility !== undefined && role === "OWNER" && ["public", "restricted", "private"].includes(visibility)) {
        updates.visibility = visibility;
    }
    if (Array.isArray(rules)) {
        updates.rules = rules
            .filter((r) => r && String(r.title || "").trim())
            .map((r, idx) => ({
                order: Number(r.order) || idx + 1,
                title: String(r.title).trim().slice(0, 100),
                description: String(r.description || "").trim().slice(0, 500),
            }))
            .slice(0, 15);
    }
    if (Array.isArray(flairs)) {
        updates.flairs = flairs.map((f) => String(f).trim()).filter(Boolean).slice(0, 20);
    }
    if (automodSettings && typeof automodSettings === "object") {
        updates.automodSettings = {
            minAccountAgeDays: Math.max(0, Number(automodSettings.minAccountAgeDays) || 0),
            minKarma: Math.max(0, Number(automodSettings.minKarma) || 0),
            blockedKeywords: Array.isArray(automodSettings.blockedKeywords)
                ? automodSettings.blockedKeywords.map((k) => String(k).trim().toLowerCase()).filter(Boolean).slice(0, 50)
                : [],
            aiToxicityThreshold: Math.min(1, Math.max(0.1, Number(automodSettings.aiToxicityThreshold) || 0.75)),
        };
    }

    const updated = await Community.findByIdAndUpdate(communityId, updates, { new: true, runValidators: true });

    await audit.logAudit({
        userId: actorId,
        action: "COMMUNITY_SETTINGS_UPDATE",
        resource: "Community",
        resourceId: communityId,
        newData: updates,
        ip: req.ip,
        userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
        requestId: req.requestId,
    });

    res.status(200).json({ success: true, data: updated });
});

// @route POST /api/v1/communities/:slugOrId/join
exports.joinCommunity = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const ref = String(req.params.slugOrId || "").trim();
    const query = OBJECT_ID_RE.test(ref)
        ? { _id: ref, isDeleted: { $ne: true } }
        : { slug: ref.toLowerCase(), isDeleted: { $ne: true } };

    const community = await Community.findOne(query).lean();
    if (!community) {
        return res.status(404).json({ success: false, message: "Community not found" });
    }

    const existing = await CommunityMember.findOne({ communityId: community._id, userId: actorId });
    if (existing) {
        if (existing.status === "BANNED") {
            return res.status(403).json({ success: false, message: "You are banned from this community" });
        }
        return res.status(200).json({ success: true, data: existing, message: `Membership status: ${existing.status}` });
    }

    const nextStatus = community.visibility === "public" ? "ACTIVE" : "PENDING";
    const membership = await CommunityMember.create({
        communityId: community._id,
        userId: actorId,
        role: "MEMBER",
        status: nextStatus,
    });

    if (nextStatus === "ACTIVE") {
        await Community.findByIdAndUpdate(community._id, { $inc: { membersCount: 1 } }).catch(() => null);
    }

    res.status(201).json({
        success: true,
        data: membership,
        message: nextStatus === "ACTIVE" ? "Joined community" : "Membership request submitted",
    });
});

// @route POST /api/v1/communities/:slugOrId/leave
exports.leaveCommunity = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const { communityId } = req.communityContext;

    const existing = await CommunityMember.findOne({ communityId, userId: actorId });
    if (!existing) {
        return res.status(404).json({ success: false, message: "Not a member of this community" });
    }
    if (existing.role === "OWNER") {
        return res.status(400).json({ success: false, message: "Community OWNER cannot leave without transferring ownership" });
    }

    const wasActive = existing.status === "ACTIVE";
    await CommunityMember.deleteOne({ _id: existing._id });
    if (wasActive) {
        await Community.findByIdAndUpdate(communityId, { $inc: { membersCount: -1 } }).catch(() => null);
    }

    res.status(200).json({ success: true, message: "Left community" });
});

// @route GET /api/v1/communities/:slugOrId/members
exports.getCommunityMembers = asyncHandler(async (req, res) => {
    const { communityId, role } = req.communityContext;
    const isMod = ["OWNER", "MODERATOR"].includes(role);
    const filter = { communityId };
    if (req.query.status) {
        const requestedStatus = String(req.query.status).toUpperCase();
        if (!isMod && requestedStatus !== "ACTIVE") {
            return res.status(403).json({
                success: false,
                message: "Only community moderators can view non-active memberships",
            });
        }
        filter.status = requestedStatus;
    } else if (!isMod) {
        filter.status = "ACTIVE";
    }

    const members = await CommunityMember.find(filter).sort({ createdAt: 1 }).limit(100).lean();
    const users = await User.find({ _id: { $in: members.map((m) => m.userId) } })
        .select("name username avatar")
        .lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));

    res.status(200).json({
        success: true,
        data: members.map((m) => {
            const sanitized = isMod ? m : { _id: m._id, communityId: m.communityId, userId: m.userId, role: m.role, status: m.status, createdAt: m.createdAt };
            return { ...sanitized, user: userMap.get(m.userId.toString()) || null };
        }),
    });
});

// @route PATCH /api/v1/communities/:slugOrId/members/:userId
exports.moderateCommunityMember = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const { communityId, role: actorRole } = req.communityContext;
    const targetUserId = String(req.params.userId);
    const { status, role, mutedHours, banReason } = req.body || {};

    const member = await CommunityMember.findOne({ communityId, userId: targetUserId });
    if (!member) {
        return res.status(404).json({ success: false, message: "Community member not found" });
    }

    if (member.role === "OWNER") {
        return res.status(403).json({ success: false, message: "Cannot moderate the community OWNER" });
    }
    if (member.role === "MODERATOR" && actorRole !== "OWNER") {
        return res.status(403).json({ success: false, message: "Only community OWNER can moderate other moderators" });
    }

    const oldState = { role: member.role, status: member.status };
    const wasActive = member.status === "ACTIVE";

    if (role !== undefined) {
        if (!["MODERATOR", "TRUSTED", "MEMBER"].includes(role)) {
            return res.status(400).json({ success: false, message: "Invalid community role" });
        }
        if (role === "MODERATOR" && actorRole !== "OWNER") {
            return res.status(403).json({ success: false, message: "Only community OWNER can appoint moderators" });
        }
        member.role = role;
    }

    if (status !== undefined) {
        if (!["PENDING", "ACTIVE", "MUTED", "BANNED"].includes(status)) {
            return res.status(400).json({ success: false, message: "Invalid member status" });
        }
        member.status = status;
        const parsedMutedHours = mutedHours !== undefined ? Number(mutedHours) : null;
        if (status === "MUTED" && parsedMutedHours !== null) {
            if (!Number.isFinite(parsedMutedHours) || parsedMutedHours <= 0 || parsedMutedHours > 24 * 365) {
                return res.status(400).json({ success: false, message: "mutedHours must be between 1 and 8760" });
            }
            member.mutedUntil = new Date(Date.now() + parsedMutedHours * 3600 * 1000);
        } else {
            member.mutedUntil = null;
        }
        if (banReason !== undefined) member.banReason = String(banReason).trim().slice(0, 300);
    }

    await member.save();
    const isActiveNow = member.status === "ACTIVE";
    if (!wasActive && isActiveNow) {
        await Community.findByIdAndUpdate(communityId, { $inc: { membersCount: 1 } }).catch(() => null);
    } else if (wasActive && !isActiveNow) {
        await Community.findByIdAndUpdate(communityId, { $inc: { membersCount: -1 } }).catch(() => null);
    }

    await audit.logAudit({
        userId: actorId,
        action: "COMMUNITY_MEMBER_MODERATE",
        resource: "CommunityMember",
        resourceId: member._id,
        oldData: oldState,
        newData: { role: member.role, status: member.status, banReason: member.banReason },
        ip: req.ip,
        userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
        requestId: req.requestId,
    });

    res.status(200).json({ success: true, data: member });
});

// @route GET /api/v1/communities/:slugOrId/posts
exports.getCommunityPosts = asyncHandler(async (req, res) => {
    const { communityId } = req.communityContext;
    const viewerId = (req.user?._id || req.user?.id || "").toString();
    const flair = String(req.query.flair || "").trim();

    const filter = {
        communityId,
        status: "published",
        isDeleted: { $ne: true },
        moderationStatus: { $ne: "flagged_hidden" },
    };
    if (flair) filter.postFlair = flair;

    const rawPosts = await Post.find(filter)
        .sort({ isPinnedInCommunity: -1, createdAt: -1 })
        .limit(30)
        .lean();

    const data = rawPosts.length > 0 ? await richPosts.hydrateRichPosts(rawPosts, viewerId || null) : [];
    res.status(200).json({ success: true, data });
});

// @route GET /api/v1/communities/:slugOrId/mod-queue
exports.getCommunityModQueue = asyncHandler(async (req, res) => {
    const { communityId } = req.communityContext;
    const posts = await Post.find({
        communityId,
        isDeleted: { $ne: true },
        moderationStatus: { $in: ["needs_review", "flagged_hidden"] },
    })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();

    const pendingMembers = await CommunityMember.find({ communityId, status: "PENDING" }).lean();
    const users = pendingMembers.length
        ? await User.find({ _id: { $in: pendingMembers.map((m) => m.userId) } }).select("name username avatar").lean()
        : [];
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));

    res.status(200).json({
        success: true,
        data: {
            posts,
            pendingMembers: pendingMembers.map((m) => ({ ...m, user: userMap.get(m.userId.toString()) || null })),
        },
    });
});

// @route PATCH /api/v1/communities/:slugOrId/posts/:postId/moderate
exports.moderateCommunityPost = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const { communityId } = req.communityContext;
    const { action, removalRuleId } = req.body || {};

    const post = await Post.findOne({ _id: req.params.postId, communityId, isDeleted: { $ne: true } });
    if (!post) {
        return res.status(404).json({ success: false, message: "Community post not found" });
    }

    switch (action) {
        case "pin":
            post.isPinnedInCommunity = true;
            break;
        case "unpin":
            post.isPinnedInCommunity = false;
            break;
        case "lock_comments":
            post.commentsLocked = true;
            break;
        case "unlock_comments":
            post.commentsLocked = false;
            break;
        case "approve":
            post.moderationStatus = "approved";
            post.removalRuleId = null;
            post.removedBy = null;
            break;
        case "remove":
            post.moderationStatus = "flagged_hidden";
            post.removalRuleId = removalRuleId ? String(removalRuleId).slice(0, 64) : "community_rule";
            post.removedBy = actorId;
            break;
        default:
            return res.status(400).json({ success: false, message: "Unsupported community moderation action" });
    }

    await post.save();

    await audit.logAudit({
        userId: actorId,
        action: `COMMUNITY_POST_${String(action).toUpperCase()}`,
        resource: "Post",
        resourceId: post._id,
        newData: {
            communityId,
            action,
            removalRuleId: post.removalRuleId,
            isPinnedInCommunity: post.isPinnedInCommunity,
            commentsLocked: post.commentsLocked,
            moderationStatus: post.moderationStatus,
        },
        ip: req.ip,
        userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
        requestId: req.requestId,
    });

    res.status(200).json({ success: true, data: post });
});
