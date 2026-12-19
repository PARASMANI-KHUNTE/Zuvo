const { asyncHandler, models, audit, contextAuth, richPosts, escapeRegex } = require("@zuvo/shared");

const Organization = models.Organization();
const OrganizationMember = models.OrganizationMember();
const User = models.User();
const Post = models.Post();

const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;
const ALLOWED_ORG_ROLES = [
    "OWNER",
    "ADMIN",
    "CONTENT_EDITOR",
    "MODERATOR",
    "RECRUITER",
    "MARKETPLACE_MANAGER",
    "ANALYST",
];

// @route POST /api/v1/orgs
exports.createOrg = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const { name, tagline, description, logo, banner, industry, size, website, location } = req.body || {};

    if (!name || String(name).trim().length < 2) {
        return res.status(400).json({ success: false, message: "Organization name must be at least 2 characters" });
    }

    const org = await Organization.create({
        name: String(name).trim(),
        tagline: String(tagline || "").trim(),
        description: String(description || "").trim(),
        logo: String(logo || "").trim(),
        banner: String(banner || "").trim(),
        industry: String(industry || "").trim(),
        size: ["1-10", "11-50", "51-200", "201-1000", "1000+"].includes(size) ? size : "",
        website: String(website || "").trim(),
        location: String(location || "").trim(),
        ownerId: actorId,
        membersCount: 1,
    });

    await OrganizationMember.create({
        orgId: org._id,
        userId: actorId,
        role: "OWNER",
        status: "ACTIVE",
        invitedBy: actorId,
    });

    await audit.logAudit({
        userId: actorId,
        action: "ORG_CREATE",
        resource: "Organization",
        resourceId: org._id,
        newData: { name: org.name, slug: org.slug },
        ip: req.ip,
        userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
        requestId: req.requestId,
    });

    res.status(201).json({ success: true, data: org });
});

// @route GET /api/v1/orgs/mine
exports.getMyOrgs = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const memberships = await OrganizationMember.find({ userId: actorId, status: "ACTIVE" }).lean();
    if (memberships.length === 0) {
        return res.status(200).json({ success: true, data: [] });
    }

    const orgIds = memberships.map((m) => m.orgId);
    const orgs = await Organization.find({ _id: { $in: orgIds }, isDeleted: { $ne: true } }).lean();
    const memMap = new Map(memberships.map((m) => [m.orgId.toString(), m]));

    const data = orgs.map((org) => {
        const mem = memMap.get(org._id.toString());
        return {
            ...org,
            viewerRole: mem?.role || null,
            viewerPermissions: contextAuth.getEffectiveOrgPermissions(mem?.role, mem?.permissions),
        };
    });

    res.status(200).json({ success: true, data });
});

// @route GET /api/v1/orgs
exports.listOrgs = asyncHandler(async (req, res) => {
    const q = String(req.query.q || "").trim().slice(0, 80);
    const filter = { isDeleted: { $ne: true } };
    if (q) {
        const safeQ = escapeRegex(q);
        filter.$or = [
            { name: { $regex: safeQ, $options: "i" } },
            { industry: { $regex: safeQ, $options: "i" } },
            { tagline: { $regex: safeQ, $options: "i" } },
        ];
    }

    const orgs = await Organization.find(filter).sort({ membersCount: -1, createdAt: -1 }).limit(30).lean();
    res.status(200).json({ success: true, data: orgs });
});

// @route GET /api/v1/orgs/:slugOrId
exports.getOrg = asyncHandler(async (req, res) => {
    const ref = String(req.params.slugOrId || "").trim();
    const query = OBJECT_ID_RE.test(ref)
        ? { _id: ref, isDeleted: { $ne: true } }
        : { slug: ref.toLowerCase(), isDeleted: { $ne: true } };

    const org = await Organization.findOne(query).lean();
    if (!org) {
        return res.status(404).json({ success: false, message: "Organization not found" });
    }

    const actorId = (req.user?._id || req.user?.id || "").toString();
    const viewerMembership = actorId
        ? await OrganizationMember.findOne({ orgId: org._id, userId: actorId, status: "ACTIVE" }).lean()
        : null;

    const rawPosts = await Post.find({
        organizationId: org._id,
        status: "published",
        isDeleted: { $ne: true },
        moderationStatus: { $ne: "flagged_hidden" },
    })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean();

    const posts = rawPosts.length > 0 ? await richPosts.hydrateRichPosts(rawPosts, actorId || null) : [];

    res.status(200).json({
        success: true,
        data: {
            ...org,
            viewerRole: viewerMembership?.role || null,
            viewerPermissions: viewerMembership
                ? contextAuth.getEffectiveOrgPermissions(viewerMembership.role, viewerMembership.permissions)
                : [],
            posts,
        },
    });
});

// @route PATCH /api/v1/orgs/:orgId
exports.updateOrg = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const allowed = ["name", "tagline", "description", "logo", "banner", "industry", "size", "website", "location"];
    const updates = {};
    for (const key of allowed) {
        if (req.body[key] !== undefined) updates[key] = req.body[key];
    }

    const updated = await Organization.findByIdAndUpdate(req.orgContext.orgId, updates, {
        new: true,
        runValidators: true,
    });

    await audit.logAudit({
        userId: actorId,
        action: "ORG_UPDATE",
        resource: "Organization",
        resourceId: req.orgContext.orgId,
        newData: updates,
        ip: req.ip,
        userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
        requestId: req.requestId,
    });

    res.status(200).json({ success: true, data: updated });
});

// @route GET /api/v1/orgs/:orgId/members
exports.getOrgMembers = asyncHandler(async (req, res) => {
    const members = await OrganizationMember.find({ orgId: req.orgContext.orgId }).sort({ createdAt: 1 }).lean();
    const userIds = members.map((m) => m.userId);
    const users = await User.find({ _id: { $in: userIds } }).select("name username avatar bio").lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));

    const enriched = members.map((m) => ({
        ...m,
        user: userMap.get(m.userId.toString()) || null,
    }));

    res.status(200).json({ success: true, data: enriched });
});

// @route POST /api/v1/orgs/:orgId/members
exports.addOrgMember = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const { userId, username, role = "ANALYST", status = "ACTIVE" } = req.body || {};

    if (!ALLOWED_ORG_ROLES.includes(role)) {
        return res.status(400).json({ success: false, message: "Invalid organization role" });
    }
    if (role === "OWNER" && req.orgContext.role !== "OWNER") {
        return res.status(403).json({ success: false, message: "Only an OWNER can assign OWNER role" });
    }

    let targetUser = null;
    if (userId && OBJECT_ID_RE.test(String(userId))) {
        targetUser = await User.findById(userId).select("_id name username avatar").lean();
    } else if (username) {
        targetUser = await User.findOne({ username: String(username).trim().toLowerCase() }).select("_id name username avatar").lean();
    }

    if (!targetUser) {
        return res.status(404).json({ success: false, message: "Target user not found" });
    }

    const existing = await OrganizationMember.findOne({ orgId: req.orgContext.orgId, userId: targetUser._id });
    if (existing) {
        return res.status(409).json({ success: false, message: "User is already a member of this organization" });
    }

    const member = await OrganizationMember.create({
        orgId: req.orgContext.orgId,
        userId: targetUser._id,
        role,
        status: ["INVITED", "ACTIVE", "SUSPENDED"].includes(status) ? status : "ACTIVE",
        invitedBy: actorId,
    });

    if (member.status === "ACTIVE") {
        await Organization.findByIdAndUpdate(req.orgContext.orgId, { $inc: { membersCount: 1 } }).catch(() => null);
    }

    await contextAuth.invalidateOrgContextCache(req.orgContext.orgId, targetUser._id.toString());

    await audit.logAudit({
        userId: actorId,
        action: "ORG_MEMBER_ADD",
        resource: "OrganizationMember",
        resourceId: member._id,
        newData: { orgId: req.orgContext.orgId, targetUserId: targetUser._id, role, status: member.status },
        ip: req.ip,
        userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
        requestId: req.requestId,
    });

    res.status(201).json({ success: true, data: { ...member.toObject(), user: targetUser } });
});

// @route PATCH /api/v1/orgs/:orgId/members/:userId
exports.updateOrgMemberRole = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const targetUserId = String(req.params.userId);
    const { role, status, permissions } = req.body || {};

    if (!OBJECT_ID_RE.test(targetUserId)) {
        return res.status(400).json({ success: false, message: "Invalid target user ID" });
    }

    if (!OBJECT_ID_RE.test(targetUserId)) {
        return res.status(400).json({ success: false, message: "Invalid target user ID" });
    }

    const member = await OrganizationMember.findOne({ orgId: req.orgContext.orgId, userId: targetUserId });
    if (!member) {
        return res.status(404).json({ success: false, message: "Organization member not found" });
    }

    if (member.role === "OWNER" && req.orgContext.role !== "OWNER") {
        return res.status(403).json({ success: false, message: "Only an OWNER can remove an OWNER membership" });
    }

    if (member.role === "OWNER" && req.orgContext.role !== "OWNER") {
        return res.status(403).json({ success: false, message: "Only an OWNER can modify an OWNER membership" });
    }
    if (role === "OWNER" && req.orgContext.role !== "OWNER") {
        return res.status(403).json({ success: false, message: "Only an OWNER can promote someone to OWNER" });
    }

    if (member.role === "OWNER" && ((role && role !== "OWNER") || (status && status !== "ACTIVE"))) {
        const activeOwnersCount = await OrganizationMember.countDocuments({
            orgId: req.orgContext.orgId,
            role: "OWNER",
            status: "ACTIVE",
        });
        if (activeOwnersCount <= 1) {
            return res.status(400).json({ success: false, message: "Cannot demote or suspend the last active OWNER" });
        }
    }

    const oldData = { role: member.role, status: member.status, permissions: member.permissions };
    const wasActive = member.status === "ACTIVE";

    if (role !== undefined) {
        if (!ALLOWED_ORG_ROLES.includes(role)) {
            return res.status(400).json({ success: false, message: "Invalid organization role" });
        }
        member.role = role;
    }
    if (status !== undefined) {
        if (!["INVITED", "ACTIVE", "SUSPENDED"].includes(status)) {
            return res.status(400).json({ success: false, message: "Invalid membership status" });
        }
        member.status = status;
    }
    if (Array.isArray(permissions)) {
        const allowedPerms = new Set(
            Object.values(contextAuth.ORG_ROLE_PERMISSIONS)
                .flat()
                .filter((p) => p !== "*")
        );
        const requestedPerms = [...new Set(permissions.map((p) => String(p).trim()).filter(Boolean))].slice(0, 20);
        const isOwner = req.orgContext.role === "OWNER";
        for (const perm of requestedPerms) {
            if (perm === "*") {
                if (!isOwner) {
                    return res.status(403).json({
                        success: false,
                        message: "Only an OWNER can grant wildcard permissions",
                    });
                }
                continue;
            }
            if (!allowedPerms.has(perm)) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid organization permission: ${perm}`,
                });
            }
            if ((perm === "org:manage" || perm === "org:roles") && !isOwner) {
                return res.status(403).json({
                    success: false,
                    message: "Only an OWNER can grant organization management permissions",
                });
            }
        }
        member.permissions = requestedPerms;
    }

    await member.save();
    await contextAuth.invalidateOrgContextCache(req.orgContext.orgId, targetUserId);

    const isActiveNow = member.status === "ACTIVE";
    if (!wasActive && isActiveNow) {
        await Organization.findByIdAndUpdate(req.orgContext.orgId, { $inc: { membersCount: 1 } }).catch(() => null);
    } else if (wasActive && !isActiveNow) {
        await Organization.findByIdAndUpdate(req.orgContext.orgId, { $inc: { membersCount: -1 } }).catch(() => null);
    }

    await audit.logAudit({
        userId: actorId,
        action: "ORG_MEMBER_ROLE_UPDATE",
        resource: "OrganizationMember",
        resourceId: member._id,
        oldData,
        newData: { role: member.role, status: member.status, permissions: member.permissions },
        ip: req.ip,
        userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
        requestId: req.requestId,
    });

    res.status(200).json({ success: true, data: member });
});

// @route DELETE /api/v1/orgs/:orgId/members/:userId
exports.removeOrgMember = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const targetUserId = String(req.params.userId);

    if (!OBJECT_ID_RE.test(targetUserId)) {
        return res.status(400).json({ success: false, message: "Invalid target user ID" });
    }

    const member = await OrganizationMember.findOne({ orgId: req.orgContext.orgId, userId: targetUserId });
    if (!member) {
        return res.status(404).json({ success: false, message: "Organization member not found" });
    }

    if (member.role === "OWNER" && req.orgContext.role !== "OWNER") {
        return res.status(403).json({ success: false, message: "Only an OWNER can remove an OWNER membership" });
    }

    if (member.role === "OWNER") {
        const activeOwnersCount = await OrganizationMember.countDocuments({
            orgId: req.orgContext.orgId,
            role: "OWNER",
            status: "ACTIVE",
        });
        if (activeOwnersCount <= 1) {
            return res.status(400).json({ success: false, message: "Cannot remove the sole remaining OWNER" });
        }
    }

    const wasActive = member.status === "ACTIVE";
    await OrganizationMember.deleteOne({ _id: member._id });
    if (wasActive) {
        await Organization.findByIdAndUpdate(req.orgContext.orgId, { $inc: { membersCount: -1 } }).catch(() => null);
    }
    await contextAuth.invalidateOrgContextCache(req.orgContext.orgId, targetUserId);

    await audit.logAudit({
        userId: actorId,
        action: "ORG_MEMBER_REMOVE",
        resource: "OrganizationMember",
        resourceId: member._id,
        oldData: { orgId: req.orgContext.orgId, targetUserId, role: member.role },
        ip: req.ip,
        userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
        requestId: req.requestId,
    });

    res.status(200).json({ success: true, message: "Member removed" });
});
