const models = require("./models");
const { redisClient } = require("../infra/redis");
const logger = require("../infra/logger");

const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;

const ORG_ROLE_PERMISSIONS = Object.freeze({
    OWNER: ["*"],
    ADMIN: [
        "org:manage",
        "org:roles",
        "post:publish",
        "post:edit",
        "post:moderate",
        "job:manage",
        "job:review",
        "marketplace:manage",
        "analytics:view",
    ],
    CONTENT_EDITOR: ["post:publish", "post:edit", "analytics:view"],
    MODERATOR: ["post:moderate", "analytics:view"],
    RECRUITER: ["job:manage", "job:review", "analytics:view"],
    MARKETPLACE_MANAGER: ["marketplace:manage", "analytics:view"],
    ANALYST: ["analytics:view"],
});

const COMMUNITY_ROLE_HIERARCHY = Object.freeze({
    OWNER: 4,
    MODERATOR: 3,
    TRUSTED: 2,
    MEMBER: 1,
});

function getEffectiveOrgPermissions(role, customPermissions = []) {
    const base = ORG_ROLE_PERMISSIONS[role] || [];
    return [...new Set([...base, ...(Array.isArray(customPermissions) ? customPermissions : [])])];
}

function hasOrgPermission(role, customPermissions = [], requiredPermissions = []) {
    if (!Array.isArray(requiredPermissions) || requiredPermissions.length === 0) return true;
    const effective = getEffectiveOrgPermissions(role, customPermissions);
    if (effective.includes("*")) return true;
    return requiredPermissions.every((perm) => effective.includes(perm));
}

async function invalidateOrgContextCache(orgId, userId) {
    try {
        if (!redisClient?.isOpen) return;
        await redisClient.del(`org_ctx:${orgId}:${userId}`);
    } catch (err) {
        logger.warn(`invalidateOrgContextCache failed: ${err.message}`);
    }
}

/**
 * Fail-closed multi-tenant organization RBAC middleware.
 * Reads `X-Act-As-Org` header or `:orgId` route parameter.
 * Ensures the actor holds ACTIVE membership AND every required permission.
 */
function resolveOrgContext(requiredPermissions = [], options = {}, deps = {}) {
    const isOptional = Boolean(options.optional);
    return async (req, res, next) => {
        try {
            const rawOrgId =
                req.headers?.["x-act-as-org"] ||
                req.params?.orgId ||
                (options.fromBody ? req.body?.organizationId || req.body?.orgId : null);

            if (!rawOrgId) {
                if (isOptional) return next();
                return res.status(400).json({
                    success: false,
                    message: "Organization context is required (X-Act-As-Org or orgId)",
                });
            }

            const orgIdStr = String(rawOrgId).trim();
            if (!OBJECT_ID_RE.test(orgIdStr)) {
                return res.status(400).json({ success: false, message: "Invalid organization ID" });
            }

            const actorId = (req.user?._id || req.user?.id || "").toString();
            if (!actorId) {
                return res.status(401).json({ success: false, message: "Authentication required for organization context" });
            }

            const Organization = deps.Organization || models.Organization();
            const OrganizationMember = deps.OrganizationMember || models.OrganizationMember();
            const cache = deps.redisClient !== undefined ? deps.redisClient : redisClient;

            const cacheKey = `org_ctx:${orgIdStr}:${actorId}`;
            let cached = null;
            if (cache?.isOpen) {
                try {
                    const raw = await cache.get(cacheKey);
                    if (raw) cached = JSON.parse(raw);
                } catch {
                    cached = null;
                }
            }

            let organization = cached?.organization || null;
            let membership = cached?.membership || null;

            if (!organization || !membership) {
                const [orgDoc, memDoc] = await Promise.all([
                    Organization.findOne({ _id: orgIdStr, isDeleted: { $ne: true } }).lean(),
                    OrganizationMember.findOne({ orgId: orgIdStr, userId: actorId }).lean(),
                ]);
                organization = orgDoc;
                membership = memDoc;

                if (cache?.isOpen && organization && membership) {
                    await cache
                        .set(cacheKey, JSON.stringify({ organization, membership }), { EX: 60 })
                        .catch(() => null);
                }
            }

            if (!organization) {
                return res.status(404).json({ success: false, message: "Organization not found" });
            }

            if (!membership || membership.status !== "ACTIVE") {
                return res.status(403).json({
                    success: false,
                    message: "Active membership in this organization is required",
                });
            }

            if (!hasOrgPermission(membership.role, membership.permissions, requiredPermissions)) {
                return res.status(403).json({
                    success: false,
                    message: "Insufficient organization role permissions",
                });
            }

            req.orgContext = {
                orgId: orgIdStr,
                organization,
                membership,
                role: membership.role,
                permissions: getEffectiveOrgPermissions(membership.role, membership.permissions),
            };
            return next();
        } catch (err) {
            return next(err);
        }
    };
}

/**
 * Fail-closed community context + moderation RBAC middleware.
 * Resolves community from `:slugOrId`, `:communityId`, or body `communityId`.
 * Rejects BANNED/SUSPENDED members fail-closed on protected actions and posting.
 */
function resolveCommunityContext(allowedRoles = [], options = {}, deps = {}) {
    const isOptional = Boolean(options.optional);
    return async (req, res, next) => {
        try {
            const rawRef =
                req.params?.slugOrId ||
                req.params?.communityId ||
                (options.fromBody !== false ? req.body?.communityId : null);

            if (!rawRef) {
                if (isOptional) return next();
                return res.status(400).json({ success: false, message: "Community identifier is required" });
            }

            const refStr = String(rawRef).trim();
            const Community = deps.Community || models.Community();
            const CommunityMember = deps.CommunityMember || models.CommunityMember();

            const query = OBJECT_ID_RE.test(refStr)
                ? { _id: refStr, isDeleted: { $ne: true } }
                : { slug: refStr.toLowerCase(), isDeleted: { $ne: true } };

            const community = await Community.findOne(query).lean();
            if (!community) {
                return res.status(404).json({ success: false, message: "Community not found" });
            }

            const actorId = (req.user?._id || req.user?.id || "").toString();
            let membership = null;
            if (actorId) {
                membership = await CommunityMember.findOne({
                    communityId: community._id,
                    userId: actorId,
                }).lean();
            }

            if (membership?.status === "BANNED") {
                return res.status(403).json({
                    success: false,
                    message: "You are banned from this community",
                });
            }

            const isMutedNow =
                membership?.status === "MUTED" &&
                (!membership.mutedUntil || new Date(membership.mutedUntil).getTime() > Date.now());

            if (isMutedNow && options.rejectMuted !== false) {
                return res.status(403).json({
                    success: false,
                    message: "You are currently muted in this community",
                });
            }

            const requiresMembership =
                Boolean(options.requireActiveMember) ||
                (Array.isArray(allowedRoles) && allowedRoles.length > 0) ||
                community.visibility !== "public";

            if (requiresMembership) {
                if (!actorId) {
                    return res.status(401).json({ success: false, message: "Authentication required for this community" });
                }
                const effectiveStatus = membership?.status === "MUTED" && !isMutedNow ? "ACTIVE" : membership?.status;
                if (!membership || effectiveStatus !== "ACTIVE") {
                    return res.status(403).json({
                        success: false,
                        message: "Active community membership is required",
                    });
                }
            }

            if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
                if (!allowedRoles.includes(membership?.role)) {
                    return res.status(403).json({
                        success: false,
                        message: "Insufficient community role permissions",
                    });
                }
            }

            req.communityContext = {
                communityId: community._id.toString(),
                community,
                membership,
                role: membership?.role || null,
            };
            return next();
        } catch (err) {
            return next(err);
        }
    };
}

module.exports = {
    ORG_ROLE_PERMISSIONS,
    COMMUNITY_ROLE_HIERARCHY,
    getEffectiveOrgPermissions,
    hasOrgPermission,
    invalidateOrgContextCache,
    resolveOrgContext,
    resolveCommunityContext,
};
