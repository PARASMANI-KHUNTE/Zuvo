const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const {
    MODULE_IDS,
    THEME_PRESET_IDS,
    DEFAULT_WORKSPACE_CONFIG,
    DEFAULT_APP_THEME
} = require("../workspaceManifest");

const tokenSchema = new mongoose.Schema({
    tokenHash: { type: String, required: true, index: true },
    ip: String,
    userAgent: String,
    revoked: { type: Boolean, default: false },
    lastUsed: { type: Date, default: Date.now },
    createdAt: { type: Date, default: Date.now }
});

const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        minlength: 2
    },
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
        index: true
    },
    username: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
        index: true
    },
    password: {
        type: String,
        required: function () { return !this.googleId; }, // Required only if not using Google OAuth
        minlength: 6,
        select: false
    },
    googleId: {
        type: String,
        unique: true,
        sparse: true // Allows multiple null values
    },
    hasSetUsername: {
        type: Boolean,
        default: false
    },
    isVerified: {
        type: Boolean,
        default: false
    },
    verificationToken: String,
    resetPasswordHash: String,
    otpAttempts: {
        type: Number,
        default: 0
    },
    otpLockedUntil: Date,
    resetPasswordExpires: Date,
    role: {
        type: String,
        enum: ["user", "admin"],
        default: "user"
    },
    bio: {
        type: String,
        maxlength: [200, "Bio cannot be more than 200 characters"]
    },
    avatar: {
        type: String,
        default: "default-avatar.jpg"
    },
    banner: {
        type: String,
        default: "default-banner.jpg"
    },
    location: String,
    website: String,
    socials: {
        twitter: String,
        instagram: String,
        github: String,
        linkedin: String
    },
    accountMode: {
        type: String,
        enum: ["standard", "creator", "contributor"],
        default: "standard"
    },
    professionalProfile: {
        headline: { type: String, trim: true, maxlength: 160, default: "" },
        availability: {
            type: String,
            enum: ["open_to_work", "freelancing", "hiring", "none"],
            default: "none"
        },
        skills: [{
            _id: false,
            name: { type: String, trim: true, maxlength: 50 },
            endorsementsCount: { type: Number, default: 0, min: 0 }
        }],
        experience: [{
            title: { type: String, trim: true, maxlength: 100 },
            company: { type: String, trim: true, maxlength: 100 },
            period: { type: String, trim: true, maxlength: 60 },
            description: { type: String, trim: true, maxlength: 500, default: "" }
        }],
        education: [{
            school: { type: String, trim: true, maxlength: 120 },
            degree: { type: String, trim: true, maxlength: 120 },
            year: { type: String, trim: true, maxlength: 30, default: "" }
        }],
        portfolio: [{
            title: { type: String, trim: true, maxlength: 100 },
            url: { type: String, trim: true, maxlength: 400 },
            description: { type: String, trim: true, maxlength: 300, default: "" },
            tags: { type: [String], default: [] }
        }],
        resumeUrl: { type: String, trim: true, maxlength: 500, default: "" }
    },
    isPrivate: {
        type: Boolean,
        default: false
    },
    twoFactorEnabled: {
        type: Boolean,
        default: false
    },
    twoFactorSecret: {
        type: String,
        select: false
    },
    twoFactorPendingSecret: {
        type: String,
        select: false
    },
    notificationPreferences: {
        email: { type: Boolean, default: true },
        push: { type: Boolean, default: true },
        in_app: { type: Boolean, default: true },
        dm: { type: Boolean, default: true }
    },
    workspaceConfig: {
        activePresetId: { type: String, default: DEFAULT_WORKSPACE_CONFIG.activePresetId },
        enabledModules: {
            type: [{ type: String, enum: MODULE_IDS }],
            default: () => [...DEFAULT_WORKSPACE_CONFIG.enabledModules]
        },
        pinnedNav: {
            type: [{ type: String, enum: MODULE_IDS }],
            default: () => [...DEFAULT_WORKSPACE_CONFIG.pinnedNav]
        },
        homeWidgets: {
            storyBar: { type: Boolean, default: DEFAULT_WORKSPACE_CONFIG.homeWidgets.storyBar },
            notesStrip: { type: Boolean, default: DEFAULT_WORKSPACE_CONFIG.homeWidgets.notesStrip },
            forYouFeed: { type: Boolean, default: DEFAULT_WORKSPACE_CONFIG.homeWidgets.forYouFeed },
            trendingTags: { type: Boolean, default: DEFAULT_WORKSPACE_CONFIG.homeWidgets.trendingTags },
            nearbyListings: { type: Boolean, default: DEFAULT_WORKSPACE_CONFIG.homeWidgets.nearbyListings }
        },
        onboardingCompletedModules: { type: Boolean, default: false }
    },
    savedPresets: [{
        _id: false,
        id: { type: String, required: true },
        name: { type: String, required: true, trim: true, maxlength: 40 },
        description: { type: String, default: "", maxlength: 120 },
        icon: { type: String, default: "sparkles", maxlength: 32 },
        enabledModules: [{ type: String, enum: MODULE_IDS }],
        pinnedNav: [{ type: String, enum: MODULE_IDS }],
        homeWidgets: {
            storyBar: { type: Boolean, default: true },
            notesStrip: { type: Boolean, default: false },
            forYouFeed: { type: Boolean, default: true },
            trendingTags: { type: Boolean, default: true },
            nearbyListings: { type: Boolean, default: false }
        },
        linkedThemePresetId: { type: String, default: null },
        createdAt: { type: Date, default: Date.now }
    }],
    uiPreferences: {
        theme: {
            presetId: { type: String, enum: THEME_PRESET_IDS, default: DEFAULT_APP_THEME.presetId },
            mode: { type: String, enum: ["dark", "light"], default: DEFAULT_APP_THEME.mode },
            accentHex: { type: String, default: null },
            density: { type: String, enum: ["compact", "comfortable"], default: DEFAULT_APP_THEME.density },
            radius: { type: String, enum: ["sharp", "rounded", "pill"], default: DEFAULT_APP_THEME.radius },
            fontScale: { type: String, enum: ["sm", "md", "lg"], default: DEFAULT_APP_THEME.fontScale }
        }
    },
    refreshTokens: {
        type: [tokenSchema],
        select: false
    },
    followersCount: {
        type: Number,
        default: 0
    },
    followingCount: {
        type: Number,
        default: 0
    },
    accountStatus: {
        type: String,
        enum: ["active", "deactivated", "pending_deletion", "deleted"],
        default: "active",
        index: true
    },
    deletionScheduledAt: {
        type: Date,
        default: null
    }
}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Hash password before saving
userSchema.pre("save", async function () {
    if (!this.isModified("password")) return;
    this.password = await bcrypt.hash(this.password, 10);
});

// Compare password method
userSchema.methods.comparePassword = async function (candidatePassword) {
    return await bcrypt.compare(candidatePassword, this.password);
};

// Generate Access Token
userSchema.methods.generateAccessToken = function () {
    return jwt.sign(
        { _id: this._id, email: this.email, role: this.role },
        process.env.ACCESS_TOKEN_SECRET || process.env.JWT_SECRET,
        { expiresIn: "15m" }
    );
};

// Generate Refresh Token & Meta
userSchema.methods.generateRefreshToken = function () {
    return jwt.sign(
        { _id: this._id },
        process.env.REFRESH_TOKEN_SECRET,
        { expiresIn: "7d" }
    );
};

// Hash any token using HMAC-SHA256
userSchema.methods.hashToken = function (token) {
    return crypto
        .createHmac("sha256", process.env.REFRESH_TOKEN_SECRET)
        .update(token)
        .digest("hex");
};

const softDelete = require("../softDelete");
userSchema.plugin(softDelete);

module.exports = mongoose.models.User || mongoose.model("User", userSchema);
