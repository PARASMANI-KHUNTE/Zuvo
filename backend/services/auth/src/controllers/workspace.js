const crypto = require("crypto");
const {
    asyncHandler,
    models,
    redisClient,
    logger,
    workspaceManifest
} = require("@zuvo/shared");

const WORKSPACE_CACHE_TTL_SECONDS = 300;
const cacheKeyFor = (userId) => `user:workspace:${userId}`;

const getUserId = (req) => String(req.user?._id || req.user?.id || "");

async function safeGetCache(redis, key) {
    try {
        if (!redis || !redis.isOpen) return null;
        const raw = await redis.get(key);
        return raw ? JSON.parse(raw) : null;
    } catch (err) {
        logger.warn(`Workspace cache read failed: ${err.message}`);
        return null;
    }
}

async function safeSetCache(redis, key, value) {
    try {
        if (!redis || !redis.isOpen) return;
        await redis.set(key, JSON.stringify(value), { EX: WORKSPACE_CACHE_TTL_SECONDS });
    } catch (err) {
        logger.warn(`Workspace cache write failed: ${err.message}`);
    }
}

async function invalidateWorkspaceCache(userId, redis = redisClient) {
    if (!userId) return;
    try {
        if (redis && redis.isOpen) {
            await redis.del(cacheKeyFor(userId));
        }
    } catch (err) {
        logger.warn(`Workspace cache invalidation failed: ${err.message}`);
    }
}

function serializeSavedPresets(presets, manifestModule) {
    const {
        sanitizeModulesList,
        sanitizePinnedNav,
        normalizeHomeWidgets,
        THEME_PRESET_IDS
    } = manifestModule;
    if (!Array.isArray(presets)) return [];
    return presets.map((p) => {
        const obj = typeof p?.toObject === "function" ? p.toObject() : p || {};
        const enabledModules = sanitizeModulesList(obj.enabledModules);
        return {
            id: String(obj.id || ""),
            name: String(obj.name || "Custom Preset"),
            description: String(obj.description || ""),
            icon: String(obj.icon || "sparkles"),
            enabledModules,
            pinnedNav: sanitizePinnedNav(obj.pinnedNav, enabledModules),
            homeWidgets: normalizeHomeWidgets(obj.homeWidgets),
            linkedThemePresetId: THEME_PRESET_IDS.includes(obj.linkedThemePresetId) ? obj.linkedThemePresetId : null,
            createdAt: obj.createdAt || null
        };
    });
}

function buildWorkspacePayload(userDoc, manifestModule = workspaceManifest) {
    const {
        MODULE_MANIFEST,
        BUILTIN_PRESETS,
        APP_THEME_PRESETS,
        normalizeWorkspaceConfig,
        normalizeThemeConfig
    } = manifestModule;

    return {
        workspaceConfig: normalizeWorkspaceConfig(userDoc?.workspaceConfig),
        savedPresets: serializeSavedPresets(userDoc?.savedPresets, manifestModule),
        uiPreferences: {
            theme: normalizeThemeConfig(userDoc?.uiPreferences?.theme)
        },
        manifest: MODULE_MANIFEST,
        builtinPresets: Object.values(BUILTIN_PRESETS),
        themePresets: Object.values(APP_THEME_PRESETS)
    };
}

function createWorkspaceHandlers(deps = {}) {
    const UserModel = deps.UserModel || models.User();
    const redis = deps.redis !== undefined ? deps.redis : redisClient;
    const manifestModule = deps.manifestModule || workspaceManifest;

    const {
        BUILTIN_PRESETS,
        APP_THEME_PRESETS,
        THEME_PRESET_IDS,
        MAX_SAVED_PRESETS,
        sanitizeModulesList,
        sanitizePinnedNav,
        normalizeHomeWidgets,
        normalizeWorkspaceConfig,
        normalizeThemeConfig
    } = manifestModule;

    const getWorkspace = asyncHandler(async (req, res) => {
        const userId = getUserId(req);
        if (!userId) {
            return res.status(401).json({ success: false, message: "Not authorized to access this route" });
        }

        const key = cacheKeyFor(userId);
        const cached = await safeGetCache(redis, key);
        if (cached) {
            return res.status(200).json({ success: true, data: cached });
        }

        const user = await UserModel.findById(userId)
            .select("workspaceConfig savedPresets uiPreferences")
            .lean();
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const payload = buildWorkspacePayload(user, manifestModule);
        await safeSetCache(redis, key, payload);
        return res.status(200).json({ success: true, data: payload });
    });

    const updateWorkspace = asyncHandler(async (req, res) => {
        const userId = getUserId(req);
        const user = await UserModel.findById(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const current = normalizeWorkspaceConfig(user.workspaceConfig);
        const body = req.body || {};
        let nextConfig = { ...current };
        let nextTheme = null;

        if (body.presetId) {
            const preset = BUILTIN_PRESETS[body.presetId]
                || (user.savedPresets || []).find((p) => p.id === body.presetId);
            if (!preset) {
                return res.status(404).json({ success: false, message: "Workspace preset not found" });
            }
            const enabledModules = sanitizeModulesList(preset.enabledModules);
            nextConfig = {
                ...nextConfig,
                activePresetId: preset.id,
                enabledModules,
                pinnedNav: sanitizePinnedNav(preset.pinnedNav, enabledModules),
                homeWidgets: normalizeHomeWidgets(preset.homeWidgets)
            };
            if (body.applyLinkedTheme !== false && preset.linkedThemePresetId && APP_THEME_PRESETS[preset.linkedThemePresetId]) {
                const targetTheme = APP_THEME_PRESETS[preset.linkedThemePresetId];
                nextTheme = normalizeThemeConfig({
                    ...(user.uiPreferences?.theme?.toObject?.() || user.uiPreferences?.theme || {}),
                    presetId: targetTheme.id,
                    mode: targetTheme.mode
                });
            }
        }

        if (Array.isArray(body.enabledModules)) {
            const enabledModules = sanitizeModulesList(body.enabledModules);
            nextConfig.enabledModules = enabledModules;
            nextConfig.pinnedNav = sanitizePinnedNav(
                Array.isArray(body.pinnedNav) ? body.pinnedNav : nextConfig.pinnedNav,
                enabledModules
            );
            if (!body.presetId) {
                nextConfig.activePresetId = body.activePresetId || "custom";
            }
        } else if (Array.isArray(body.pinnedNav)) {
            nextConfig.pinnedNav = sanitizePinnedNav(body.pinnedNav, nextConfig.enabledModules);
        }

        if (body.homeWidgets && typeof body.homeWidgets === "object") {
            nextConfig.homeWidgets = normalizeHomeWidgets({
                ...nextConfig.homeWidgets,
                ...body.homeWidgets
            });
        }

        if (typeof body.onboardingCompletedModules === "boolean") {
            nextConfig.onboardingCompletedModules = body.onboardingCompletedModules;
        }

        user.workspaceConfig = nextConfig;
        if (nextTheme) {
            user.uiPreferences = {
                ...(user.uiPreferences?.toObject?.() || user.uiPreferences || {}),
                theme: {
                    presetId: nextTheme.presetId,
                    mode: nextTheme.mode,
                    accentHex: nextTheme.accentHex,
                    density: nextTheme.density,
                    radius: nextTheme.radius,
                    fontScale: nextTheme.fontScale
                }
            };
        }

        await user.save({ validateBeforeSave: true });
        await invalidateWorkspaceCache(userId, redis);

        return res.status(200).json({
            success: true,
            data: buildWorkspacePayload(user, manifestModule)
        });
    });

    const createPreset = asyncHandler(async (req, res) => {
        const userId = getUserId(req);
        const user = await UserModel.findById(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const existing = Array.isArray(user.savedPresets) ? user.savedPresets : [];
        if (existing.length >= MAX_SAVED_PRESETS) {
            return res.status(400).json({
                success: false,
                message: `Maximum of ${MAX_SAVED_PRESETS} custom presets reached`
            });
        }

        const cleanName = String(req.body.name || "").trim();
        if (existing.some((p) => String(p.name || "").trim().toLowerCase() === cleanName.toLowerCase())) {
            return res.status(409).json({ success: false, message: "A preset with this name already exists" });
        }

        const enabledModules = sanitizeModulesList(req.body.enabledModules);
        const pinnedNav = sanitizePinnedNav(req.body.pinnedNav, enabledModules);
        const homeWidgets = normalizeHomeWidgets(req.body.homeWidgets);
        const linkedThemePresetId = THEME_PRESET_IDS.includes(req.body.linkedThemePresetId)
            ? req.body.linkedThemePresetId
            : null;

        const preset = {
            id: `preset_${crypto.randomBytes(6).toString("hex")}`,
            name: cleanName,
            description: String(req.body.description || "").trim().slice(0, 120),
            icon: String(req.body.icon || "sparkles").trim().slice(0, 32) || "sparkles",
            enabledModules,
            pinnedNav,
            homeWidgets,
            linkedThemePresetId,
            createdAt: new Date()
        };

        user.savedPresets = [...existing, preset];

        if (req.body.applyImmediately === true) {
            user.workspaceConfig = {
                ...normalizeWorkspaceConfig(user.workspaceConfig),
                activePresetId: preset.id,
                enabledModules,
                pinnedNav,
                homeWidgets
            };
        }

        await user.save({ validateBeforeSave: true });
        await invalidateWorkspaceCache(userId, redis);

        return res.status(201).json({
            success: true,
            data: {
                preset,
                ...buildWorkspacePayload(user, manifestModule)
            }
        });
    });

    const updatePreset = asyncHandler(async (req, res) => {
        const userId = getUserId(req);
        const { presetId } = req.params;
        const user = await UserModel.findById(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const presets = Array.isArray(user.savedPresets) ? user.savedPresets : [];
        const index = presets.findIndex((p) => p.id === presetId);
        if (index === -1) {
            return res.status(404).json({ success: false, message: "Preset not found" });
        }

        const target = typeof presets[index]?.toObject === "function" ? presets[index].toObject() : { ...presets[index] };

        if (typeof req.body.name === "string") {
            const nextName = req.body.name.trim();
            const collision = presets.some(
                (p, idx) => idx !== index && String(p.name || "").trim().toLowerCase() === nextName.toLowerCase()
            );
            if (collision) {
                return res.status(409).json({ success: false, message: "A preset with this name already exists" });
            }
            target.name = nextName;
        }
        if (typeof req.body.description === "string") target.description = req.body.description.trim().slice(0, 120);
        if (typeof req.body.icon === "string") target.icon = req.body.icon.trim().slice(0, 32) || "sparkles";
        if (Array.isArray(req.body.enabledModules)) {
            target.enabledModules = sanitizeModulesList(req.body.enabledModules);
            target.pinnedNav = sanitizePinnedNav(
                Array.isArray(req.body.pinnedNav) ? req.body.pinnedNav : target.pinnedNav,
                target.enabledModules
            );
        } else if (Array.isArray(req.body.pinnedNav)) {
            target.pinnedNav = sanitizePinnedNav(req.body.pinnedNav, sanitizeModulesList(target.enabledModules));
        }
        if (req.body.homeWidgets && typeof req.body.homeWidgets === "object") {
            target.homeWidgets = normalizeHomeWidgets({ ...target.homeWidgets, ...req.body.homeWidgets });
        }
        if (req.body.linkedThemePresetId !== undefined) {
            target.linkedThemePresetId = THEME_PRESET_IDS.includes(req.body.linkedThemePresetId)
                ? req.body.linkedThemePresetId
                : null;
        }

        presets[index] = target;
        user.savedPresets = presets;

        if (user.workspaceConfig?.activePresetId === presetId) {
            const activeMods = sanitizeModulesList(target.enabledModules);
            user.workspaceConfig = {
                ...normalizeWorkspaceConfig(user.workspaceConfig),
                activePresetId: presetId,
                enabledModules: activeMods,
                pinnedNav: sanitizePinnedNav(target.pinnedNav, activeMods),
                homeWidgets: normalizeHomeWidgets(target.homeWidgets)
            };
        }

        await user.save({ validateBeforeSave: true });
        await invalidateWorkspaceCache(userId, redis);

        return res.status(200).json({
            success: true,
            data: buildWorkspacePayload(user, manifestModule)
        });
    });

    const deletePreset = asyncHandler(async (req, res) => {
        const userId = getUserId(req);
        const { presetId } = req.params;
        const user = await UserModel.findById(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const presets = Array.isArray(user.savedPresets) ? user.savedPresets : [];
        if (!presets.some((p) => p.id === presetId)) {
            return res.status(404).json({ success: false, message: "Preset not found" });
        }

        user.savedPresets = presets.filter((p) => p.id !== presetId);
        if (user.workspaceConfig?.activePresetId === presetId) {
            user.workspaceConfig = {
                ...normalizeWorkspaceConfig(user.workspaceConfig),
                activePresetId: "custom"
            };
        }

        await user.save({ validateBeforeSave: true });
        await invalidateWorkspaceCache(userId, redis);

        return res.status(200).json({
            success: true,
            data: buildWorkspacePayload(user, manifestModule)
        });
    });

    const updateTheme = asyncHandler(async (req, res) => {
        const userId = getUserId(req);
        const user = await UserModel.findById(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: "User not found" });
        }

        const currentTheme = user.uiPreferences?.theme?.toObject?.() || user.uiPreferences?.theme || {};
        const nextNormalized = normalizeThemeConfig({
            ...currentTheme,
            ...(req.body || {})
        });

        user.uiPreferences = {
            ...(user.uiPreferences?.toObject?.() || user.uiPreferences || {}),
            theme: {
                presetId: nextNormalized.presetId,
                mode: nextNormalized.mode,
                accentHex: nextNormalized.accentHex,
                density: nextNormalized.density,
                radius: nextNormalized.radius,
                fontScale: nextNormalized.fontScale
            }
        };

        await user.save({ validateBeforeSave: true });
        await invalidateWorkspaceCache(userId, redis);

        return res.status(200).json({
            success: true,
            data: nextNormalized
        });
    });

    const getCreatorInsights = asyncHandler(async (req, res) => {
        const userId = getUserId(req);
        if (!userId) {
            return res.status(401).json({ success: false, message: "Not authorized" });
        }
        const days = req.query?.window === "7d" ? 7 : 30;
        const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

        const PostModel = models.Post();
        const SavedModel = models.SavedPost();
        const RelModel = models.Relationship();

        const posts = await PostModel.find({
            author: userId,
            status: "published",
            isDeleted: { $ne: true },
            createdAt: { $gte: since },
        })
            .select("title postType likesCount commentsCount repostsCount createdAt")
            .sort({ createdAt: -1 })
            .lean();

        const postIds = (posts || []).map((p) => p._id);
        const [savesCount, followersCount] = await Promise.all([
            postIds.length > 0 ? SavedModel.countDocuments({ post: { $in: postIds } }) : 0,
            RelModel.countDocuments({ following: userId, status: "following" }),
        ]);

        let totalDwellMs = 0;
        if (redis?.isOpen && postIds.length > 0) {
            await Promise.all(
                postIds.slice(0, 25).map(async (pid) => {
                    const dwell = await redis.hGet(`post:dwell:${pid}`, "totalMs").catch(() => null);
                    totalDwellMs += Number(dwell) || 0;
                })
            );
        }

        const likes = posts.reduce((acc, p) => acc + (p.likesCount || 0), 0);
        const comments = posts.reduce((acc, p) => acc + (p.commentsCount || 0), 0);
        const reposts = posts.reduce((acc, p) => acc + (p.repostsCount || 0), 0);

        return res.status(200).json({
            success: true,
            data: {
                window: `${days}d`,
                postsCount: posts.length,
                followersCount,
                likesCount: likes,
                commentsCount: comments,
                repostsCount: reposts,
                savesCount,
                totalDwellMinutes: Number((totalDwellMs / 60000).toFixed(1)),
                topPosts: posts.slice(0, 5),
            },
        });
    });

    return {
        getWorkspace,
        updateWorkspace,
        createPreset,
        updatePreset,
        deletePreset,
        updateTheme,
        getCreatorInsights
    };
}

const defaultHandlers = createWorkspaceHandlers();

module.exports = {
    ...defaultHandlers,
    createWorkspaceHandlers,
    buildWorkspacePayload,
    invalidateWorkspaceCache
};
