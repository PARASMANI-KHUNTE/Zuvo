const MODULE_IDS = [
    "feed",
    "explore",
    "stories",
    "shorts",
    "live",
    "chat",
    "calls",
    "voice_notes",
    "communities",
    "marketplace",
    "jobs",
    "ic_profile",
    "business_tools",
    "notes",
    "ai_companion"
];

const MODULE_MANIFEST = [
    { id: "feed", label: "Home Feed", description: "Chronological and AI-curated posts from people you follow", category: "social", navEligible: true, phase: 1 },
    { id: "explore", label: "Explore", description: "Trending topics, suggested creators, and semantic search", category: "social", navEligible: true, phase: 1 },
    { id: "stories", label: "Stories", description: "24-hour ephemeral photo, video, and highlight rings", category: "media", navEligible: true, phase: 2 },
    { id: "shorts", label: "Shorts", description: "Full-screen vertical short video feed", category: "media", navEligible: true, phase: 1 },
    { id: "live", label: "Live Streams", description: "Interactive live video broadcasts and audio spaces", category: "media", navEligible: true, phase: 4 },
    { id: "chat", label: "Messages", description: "1:1 and group messaging with smart replies and themes", category: "messaging", navEligible: true, phase: 1 },
    { id: "calls", label: "Voice & Video Calls", description: "Real-time audio and video calling inside chats", category: "messaging", navEligible: false, phase: 4 },
    { id: "voice_notes", label: "Voice Notes", description: "In-chat audio recording and waveform playback", category: "messaging", navEligible: false, phase: 1 },
    { id: "notes", label: "Inbox Notes", description: "24-hour 60-character status notes above chat", category: "messaging", navEligible: false, phase: 2 },
    { id: "communities", label: "Communities", description: "Topic communities with rules and moderator controls", category: "profiles", navEligible: true, phase: 3 },
    { id: "ic_profile", label: "Career & Portfolio", description: "Headline, experience, skills, resume, and portfolio tabs", category: "profiles", navEligible: false, phase: 3 },
    { id: "business_tools", label: "Business Pages", description: "Organization profiles with admin-assigned team roles", category: "profiles", navEligible: true, phase: 3 },
    { id: "jobs", label: "Jobs & Gigs", description: "Opportunities and Easy-Apply career listings", category: "commerce", navEligible: true, phase: 3 },
    { id: "marketplace", label: "Marketplace", description: "Local sell, rent, and service listings with in-chat offers", category: "commerce", navEligible: true, phase: 5 },
    { id: "ai_companion", label: "AI Companion", description: "Writing assist, TL;DR summaries, Q&A, and smart replies", category: "social", navEligible: false, phase: 1 }
];

const HOME_WIDGET_DEFAULTS = {
    storyBar: true,
    notesStrip: false,
    forYouFeed: true,
    trendingTags: true,
    nearbyListings: false
};

const BUILTIN_PRESETS = {
    minimal: {
        id: "minimal",
        name: "Minimal (Focus)",
        description: "Feeds, Chat, and Stories with zero distractions",
        icon: "sparkles",
        enabledModules: ["feed", "stories", "chat"],
        pinnedNav: ["feed", "chat", "stories"],
        homeWidgets: { storyBar: true, notesStrip: false, forYouFeed: true, trendingTags: false, nearbyListings: false },
        linkedThemePresetId: "noir"
    },
    standard: {
        id: "standard",
        name: "Standard",
        description: "Balanced everyday Zuvo social experience",
        icon: "compass",
        enabledModules: ["feed", "explore", "stories", "shorts", "chat", "voice_notes", "ai_companion"],
        pinnedNav: ["feed", "explore", "shorts", "chat"],
        homeWidgets: { storyBar: true, notesStrip: false, forYouFeed: true, trendingTags: true, nearbyListings: false },
        linkedThemePresetId: "noir"
    },
    insta: {
        id: "insta",
        name: "Insta Style",
        description: "Visual feed, Stories, Shorts, Live, and expressive DMs",
        icon: "camera",
        enabledModules: ["feed", "explore", "stories", "shorts", "live", "chat", "calls", "voice_notes", "notes"],
        pinnedNav: ["feed", "explore", "shorts", "chat"],
        homeWidgets: { storyBar: true, notesStrip: true, forYouFeed: true, trendingTags: true, nearbyListings: false },
        linkedThemePresetId: "noir"
    },
    snapchat: {
        id: "snapchat",
        name: "Snapchat Style",
        description: "Camera-first Stories, Chats, Voice/Video Calls & Notes",
        icon: "ghost",
        enabledModules: ["stories", "chat", "calls", "voice_notes", "notes"],
        pinnedNav: ["chat", "stories"],
        homeWidgets: { storyBar: true, notesStrip: true, forYouFeed: false, trendingTags: false, nearbyListings: false },
        linkedThemePresetId: "oled"
    },
    twitter_x: {
        id: "twitter_x",
        name: "X / Microblog Style",
        description: "Fast posts, trends, communities, AI context, and chat",
        icon: "at-sign",
        enabledModules: ["feed", "explore", "communities", "live", "chat", "ai_companion"],
        pinnedNav: ["feed", "explore", "communities", "chat"],
        homeWidgets: { storyBar: false, notesStrip: false, forYouFeed: true, trendingTags: true, nearbyListings: false },
        linkedThemePresetId: "oled"
    },
    business: {
        id: "business",
        name: "Business / LinkedIn",
        description: "Career profiles, company pages, team RBAC, jobs, and chat",
        icon: "briefcase",
        enabledModules: ["feed", "explore", "ic_profile", "business_tools", "jobs", "communities", "chat", "calls", "ai_companion"],
        pinnedNav: ["feed", "jobs", "communities", "chat"],
        homeWidgets: { storyBar: false, notesStrip: false, forYouFeed: true, trendingTags: true, nearbyListings: false },
        linkedThemePresetId: "nord"
    },
    marketplace: {
        id: "marketplace",
        name: "Marketplace / OLX",
        description: "Focused local sell, rent, services & buyer-seller chat",
        icon: "shopping-bag",
        enabledModules: ["marketplace", "explore", "chat", "calls"],
        pinnedNav: ["marketplace", "explore", "chat"],
        homeWidgets: { storyBar: false, notesStrip: false, forYouFeed: false, trendingTags: false, nearbyListings: true },
        linkedThemePresetId: "noir"
    },
    all: {
        id: "all",
        name: "Everything (All-in-One)",
        description: "Every Zuvo vertical unlocked in one super-app",
        icon: "layers",
        enabledModules: [...MODULE_IDS],
        pinnedNav: ["feed", "explore", "shorts", "chat", "marketplace"],
        homeWidgets: { storyBar: true, notesStrip: true, forYouFeed: true, trendingTags: true, nearbyListings: true },
        linkedThemePresetId: "noir"
    }
};

const APP_THEME_PRESETS = {
    noir: {
        id: "noir",
        name: "Zuvo Noir",
        mode: "dark",
        background: "#09090B",
        surface: "#111113",
        surfaceSubtle: "#18181B",
        surfaceElevated: "#1F1F23",
        primary: "#FFFFFF",
        primaryForeground: "#09090B",
        secondary: "#A1A1AA",
        muted: "#71717A",
        accent: "#E4E4E7",
        border: "rgba(255, 255, 255, 0.08)"
    },
    oled: {
        id: "oled",
        name: "OLED Pitch",
        mode: "dark",
        background: "#000000",
        surface: "#09090B",
        surfaceSubtle: "#121215",
        surfaceElevated: "#18181B",
        primary: "#FFFFFF",
        primaryForeground: "#000000",
        secondary: "#A1A1AA",
        muted: "#71717A",
        accent: "#F4F4F5",
        border: "rgba(255, 255, 255, 0.1)"
    },
    daylight: {
        id: "daylight",
        name: "Daylight Clean",
        mode: "light",
        background: "#F8FAFC",
        surface: "#FFFFFF",
        surfaceSubtle: "#F1F5F9",
        surfaceElevated: "#E2E8F0",
        primary: "#09090B",
        primaryForeground: "#FFFFFF",
        secondary: "#475569",
        muted: "#64748B",
        accent: "#18181B",
        border: "rgba(15, 23, 42, 0.1)"
    },
    nord: {
        id: "nord",
        name: "Nord Slate",
        mode: "dark",
        background: "#0F172A",
        surface: "#1E293B",
        surfaceSubtle: "#273549",
        surfaceElevated: "#334155",
        primary: "#38BDF8",
        primaryForeground: "#09090B",
        secondary: "#94A3B8",
        muted: "#64748B",
        accent: "#7DD3FC",
        border: "rgba(148, 163, 184, 0.16)"
    },
    emerald: {
        id: "emerald",
        name: "Midnight Emerald",
        mode: "dark",
        background: "#07110D",
        surface: "#0D1B15",
        surfaceSubtle: "#13261E",
        surfaceElevated: "#1A3328",
        primary: "#10B981",
        primaryForeground: "#04120C",
        secondary: "#9CA3AF",
        muted: "#6B7280",
        accent: "#34D399",
        border: "rgba(16, 185, 129, 0.18)"
    },
    rose: {
        id: "rose",
        name: "Rose Quartz",
        mode: "dark",
        background: "#130A0E",
        surface: "#1C1016",
        surfaceSubtle: "#26161E",
        surfaceElevated: "#331D28",
        primary: "#FB7185",
        primaryForeground: "#140408",
        secondary: "#BCA3AC",
        muted: "#8C6F79",
        accent: "#FDA4AF",
        border: "rgba(251, 113, 133, 0.18)"
    },
    violet: {
        id: "violet",
        name: "Cyber Violet",
        mode: "dark",
        background: "#0B0914",
        surface: "#131022",
        surfaceSubtle: "#1C1732",
        surfaceElevated: "#251E42",
        primary: "#A78BFA",
        primaryForeground: "#090614",
        secondary: "#A5A0BD",
        muted: "#746D8F",
        accent: "#C4B5FD",
        border: "rgba(167, 139, 250, 0.18)"
    }
};

const THEME_PRESET_IDS = Object.keys(APP_THEME_PRESETS);
const MAX_SAVED_PRESETS = 10;

const DEFAULT_WORKSPACE_CONFIG = {
    activePresetId: "standard",
    enabledModules: [...BUILTIN_PRESETS.standard.enabledModules],
    pinnedNav: [...BUILTIN_PRESETS.standard.pinnedNav],
    homeWidgets: { ...BUILTIN_PRESETS.standard.homeWidgets },
    onboardingCompletedModules: false
};

const DEFAULT_APP_THEME = {
    presetId: "noir",
    mode: "dark",
    accentHex: null,
    density: "comfortable",
    radius: "rounded",
    fontScale: "md"
};

/**
 * Computes WCAG 2.1 relative luminance and chooses #09090B or #FFFFFF
 * for highest contrast foreground text on top of a hex background color.
 */
function computeContrastForeground(hex) {
    if (typeof hex !== "string" || !/^#[0-9a-fA-F]{6}$/.test(hex.trim())) {
        return "#09090B";
    }
    const clean = hex.trim().slice(1);
    const channels = [0, 2, 4].map((offset) => {
        const val = parseInt(clean.slice(offset, offset + 2), 16) / 255;
        return val <= 0.03928 ? val / 12.92 : Math.pow((val + 0.055) / 1.055, 2.4);
    });
    const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    return luminance > 0.35 ? "#09090B" : "#FFFFFF";
}

function sanitizeModulesList(list, fallback = BUILTIN_PRESETS.standard.enabledModules) {
    if (!Array.isArray(list)) return [...fallback];
    const validSet = new Set(MODULE_IDS);
    const deduped = [];
    for (const mod of list) {
        if (typeof mod === "string" && validSet.has(mod) && !deduped.includes(mod)) {
            deduped.push(mod);
        }
    }
    return deduped.length > 0 ? deduped : [...fallback];
}

function sanitizePinnedNav(pinned, enabledModules) {
    const enabledSet = new Set(enabledModules);
    const source = Array.isArray(pinned) ? pinned : DEFAULT_WORKSPACE_CONFIG.pinnedNav;
    const filtered = [];
    for (const id of source) {
        if (typeof id === "string" && enabledSet.has(id) && !filtered.includes(id)) {
            filtered.push(id);
            if (filtered.length >= 5) break;
        }
    }
    if (filtered.length === 0) {
        return enabledModules.slice(0, Math.min(4, enabledModules.length));
    }
    return filtered;
}

function normalizeHomeWidgets(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    return {
        storyBar: typeof src.storyBar === "boolean" ? src.storyBar : HOME_WIDGET_DEFAULTS.storyBar,
        notesStrip: typeof src.notesStrip === "boolean" ? src.notesStrip : HOME_WIDGET_DEFAULTS.notesStrip,
        forYouFeed: typeof src.forYouFeed === "boolean" ? src.forYouFeed : HOME_WIDGET_DEFAULTS.forYouFeed,
        trendingTags: typeof src.trendingTags === "boolean" ? src.trendingTags : HOME_WIDGET_DEFAULTS.trendingTags,
        nearbyListings: typeof src.nearbyListings === "boolean" ? src.nearbyListings : HOME_WIDGET_DEFAULTS.nearbyListings
    };
}

function normalizeWorkspaceConfig(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const enabledModules = sanitizeModulesList(src.enabledModules);
    const pinnedNav = sanitizePinnedNav(src.pinnedNav, enabledModules);
    const homeWidgets = normalizeHomeWidgets(src.homeWidgets);
    const activePresetId = typeof src.activePresetId === "string" && src.activePresetId.trim()
        ? src.activePresetId.trim().slice(0, 64)
        : "custom";

    return {
        activePresetId,
        enabledModules,
        pinnedNav,
        homeWidgets,
        onboardingCompletedModules: Boolean(src.onboardingCompletedModules)
    };
}

function normalizeThemeConfig(raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const presetId = THEME_PRESET_IDS.includes(src.presetId) ? src.presetId : DEFAULT_APP_THEME.presetId;
    const preset = APP_THEME_PRESETS[presetId];
    const mode = src.mode === "light" || src.mode === "dark" ? src.mode : preset.mode;
    const accentHex = typeof src.accentHex === "string" && /^#[0-9a-fA-F]{6}$/.test(src.accentHex.trim())
        ? src.accentHex.trim().toUpperCase()
        : null;
    const density = ["compact", "comfortable"].includes(src.density) ? src.density : DEFAULT_APP_THEME.density;
    const radius = ["sharp", "rounded", "pill"].includes(src.radius) ? src.radius : DEFAULT_APP_THEME.radius;
    const fontScale = ["sm", "md", "lg"].includes(src.fontScale) ? src.fontScale : DEFAULT_APP_THEME.fontScale;

    return {
        presetId,
        mode,
        accentHex,
        density,
        radius,
        fontScale,
        contrastForeground: computeContrastForeground(accentHex || preset.primary)
    };
}

module.exports = {
    MODULE_IDS,
    MODULE_MANIFEST,
    HOME_WIDGET_DEFAULTS,
    BUILTIN_PRESETS,
    APP_THEME_PRESETS,
    THEME_PRESET_IDS,
    MAX_SAVED_PRESETS,
    DEFAULT_WORKSPACE_CONFIG,
    DEFAULT_APP_THEME,
    computeContrastForeground,
    sanitizeModulesList,
    sanitizePinnedNav,
    normalizeHomeWidgets,
    normalizeWorkspaceConfig,
    normalizeThemeConfig
};
