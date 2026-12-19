const Joi = require("joi");
const {
    workspaceManifest: { MODULE_IDS, THEME_PRESET_IDS }
} = require("@zuvo/shared");

const moduleIdSchema = Joi.string().valid(...MODULE_IDS);
const homeWidgetsSchema = Joi.object({
    storyBar: Joi.boolean().optional(),
    notesStrip: Joi.boolean().optional(),
    forYouFeed: Joi.boolean().optional(),
    trendingTags: Joi.boolean().optional(),
    nearbyListings: Joi.boolean().optional()
});

const passwordRule = Joi.string().required().min(8).regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
    .message("Password must contain at least one uppercase letter, one lowercase letter, and one number");

const safeUrlRule = Joi.string().allow("", null).max(500).custom((value, helpers) => {
    if (!value) return value;
    const trimmed = String(value).trim();
    if (trimmed.startsWith("/")) return trimmed;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
            return trimmed;
        }
    } catch {
        // fall through to invalid error
    }
    return helpers.error("any.invalid");
}, "safe HTTP(S) URL").message("URL must use http://, https://, or a relative path");

// FIX B8: Role removed — users cannot self-assign roles (server assigns "user" by default)
exports.registerSchema = Joi.object({
    name: Joi.string().required().min(2).max(50),
    username: Joi.string().required().alphanum().min(3).max(30),
    email: Joi.string().email().required(),
    password: passwordRule
});

exports.loginSchema = Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().required(),
    twoFactorCode: Joi.string().trim().max(12).allow("").optional()
});

exports.forgotPasswordSchema = Joi.object({
    email: Joi.string().email().required()
});

exports.resetPasswordSchema = Joi.object({
    email: Joi.string().email().required(),
    otp: Joi.string().trim().min(4).max(12).required(),
    newPassword: passwordRule
});

exports.changePasswordSchema = Joi.object({
    currentPassword: Joi.string().required(),
    newPassword: passwordRule
});

exports.updateProfileSchema = Joi.object({
    name: Joi.string().trim().min(2).max(50).optional(),
    username: Joi.string().trim().regex(/^[a-zA-Z0-9_]{3,30}$/).message("Username must be 3-30 alphanumeric/underscore characters").optional(),
    bio: Joi.string().allow("").max(300).optional(),
    avatar: safeUrlRule.optional(),
    banner: safeUrlRule.optional(),
    location: Joi.string().allow("").max(100).optional(),
    website: safeUrlRule.optional(),
    isPrivate: Joi.boolean().optional(),
    hasSetUsername: Joi.boolean().optional(),
    socials: Joi.object({
        twitter: Joi.string().allow("").max(100).optional(),
        instagram: Joi.string().allow("").max(100).optional(),
        github: Joi.string().allow("").max(100).optional(),
        linkedin: Joi.string().allow("").max(100).optional()
    }).optional(),
    accountMode: Joi.string().valid("standard", "creator", "contributor").optional(),
    professionalProfile: Joi.object({
        headline: Joi.string().allow("").max(160).optional(),
        availability: Joi.string().valid("open_to_work", "freelancing", "hiring", "none").optional(),
        skills: Joi.array().items(
            Joi.object({
                name: Joi.string().trim().min(1).max(50).required()
            })
        ).max(30).optional(),
        experience: Joi.array().items(
            Joi.object({
                _id: Joi.string().optional(),
                title: Joi.string().trim().max(100).required(),
                company: Joi.string().trim().max(100).required(),
                period: Joi.string().trim().max(60).allow("").optional(),
                description: Joi.string().trim().max(500).allow("").optional()
            })
        ).max(20).optional(),
        education: Joi.array().items(
            Joi.object({
                _id: Joi.string().optional(),
                school: Joi.string().trim().max(120).required(),
                degree: Joi.string().trim().max(120).required(),
                year: Joi.string().trim().max(30).allow("").optional()
            })
        ).max(15).optional(),
        portfolio: Joi.array().items(
            Joi.object({
                _id: Joi.string().optional(),
                title: Joi.string().trim().max(100).required(),
                url: safeUrlRule.required(),
                description: Joi.string().trim().max(300).allow("").optional(),
                tags: Joi.array().items(Joi.string().trim().max(30)).max(8).optional()
            })
        ).max(15).optional(),
        resumeUrl: safeUrlRule.optional()
    }).optional()
});

exports.workspaceUpdateSchema = Joi.object({
    presetId: Joi.string().trim().max(64).optional(),
    activePresetId: Joi.string().trim().max(64).optional(),
    applyLinkedTheme: Joi.boolean().optional(),
    enabledModules: Joi.array().items(moduleIdSchema).min(1).unique().optional(),
    pinnedNav: Joi.array().items(moduleIdSchema).max(5).unique().optional(),
    homeWidgets: homeWidgetsSchema.optional(),
    onboardingCompletedModules: Joi.boolean().optional()
}).or("presetId", "enabledModules", "pinnedNav", "homeWidgets", "onboardingCompletedModules");

exports.createPresetSchema = Joi.object({
    name: Joi.string().trim().min(2).max(40).required(),
    description: Joi.string().trim().allow("").max(120).optional(),
    icon: Joi.string().trim().max(32).optional(),
    enabledModules: Joi.array().items(moduleIdSchema).min(1).unique().required(),
    pinnedNav: Joi.array().items(moduleIdSchema).max(5).unique().optional(),
    homeWidgets: homeWidgetsSchema.optional(),
    linkedThemePresetId: Joi.string().valid(...THEME_PRESET_IDS).allow(null, "").optional(),
    applyImmediately: Joi.boolean().optional()
});

exports.updatePresetSchema = Joi.object({
    name: Joi.string().trim().min(2).max(40).optional(),
    description: Joi.string().trim().allow("").max(120).optional(),
    icon: Joi.string().trim().max(32).optional(),
    enabledModules: Joi.array().items(moduleIdSchema).min(1).unique().optional(),
    pinnedNav: Joi.array().items(moduleIdSchema).max(5).unique().optional(),
    homeWidgets: homeWidgetsSchema.optional(),
    linkedThemePresetId: Joi.string().valid(...THEME_PRESET_IDS).allow(null, "").optional()
}).min(1);

exports.themeUpdateSchema = Joi.object({
    presetId: Joi.string().valid(...THEME_PRESET_IDS).optional(),
    mode: Joi.string().valid("dark", "light").optional(),
    accentHex: Joi.string().trim().regex(/^#[0-9a-fA-F]{6}$/).message("accentHex must be a valid 6-digit hex color (e.g. #10B981)").allow(null, "").optional(),
    density: Joi.string().valid("compact", "comfortable").optional(),
    radius: Joi.string().valid("sharp", "rounded", "pill").optional(),
    fontScale: Joi.string().valid("sm", "md", "lg").optional()
}).min(1);
