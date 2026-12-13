export type ModuleId =
    | "feed"
    | "explore"
    | "stories"
    | "shorts"
    | "live"
    | "chat"
    | "calls"
    | "voice_notes"
    | "communities"
    | "marketplace"
    | "jobs"
    | "ic_profile"
    | "business_tools"
    | "notes"
    | "ai_companion";

export interface WorkspaceModuleMeta {
    id: ModuleId;
    label: string;
    description: string;
    category: "social" | "media" | "messaging" | "profiles" | "commerce";
    navEligible: boolean;
    phase: number;
}

export interface HomeWidgetsConfig {
    storyBar?: boolean;
    notesStrip?: boolean;
    forYouFeed?: boolean;
    trendingTags?: boolean;
    nearbyListings?: boolean;
    [key: string]: boolean | undefined;
}

export interface WorkspaceConfig {
    activePresetId: string;
    enabledModules: ModuleId[];
    pinnedNav: string[];
    homeWidgets: HomeWidgetsConfig;
    onboardingCompletedModules: boolean;
}

export interface WorkspacePreset {
    id: string;
    presetId?: string;
    name: string;
    description: string;
    icon: string;
    enabledModules: ModuleId[];
    pinnedNav: string[];
    homeWidgets: HomeWidgetsConfig;
    linkedThemePresetId?: string;
    isBuiltin?: boolean;
}

export const MAX_SAVED_PRESETS = 10;

export const MODULE_MANIFEST: WorkspaceModuleMeta[] = [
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
    { id: "ai_companion", label: "AI Companion", description: "Writing assist, TL;DR summaries, Q&A, and smart replies", category: "social", navEligible: false, phase: 1 },
];

export const BUILTIN_PRESETS: Record<string, WorkspacePreset> = {
    minimal: {
        id: "minimal",
        name: "Minimal (Focus)",
        description: "Feeds, Chat, and Stories with zero distractions",
        icon: "sparkles",
        enabledModules: ["feed", "stories", "chat"],
        pinnedNav: ["feed", "chat", "stories"],
        homeWidgets: { storyBar: true, notesStrip: false, forYouFeed: true, trendingTags: false, nearbyListings: false },
        linkedThemePresetId: "noir",
        isBuiltin: true,
    },
    standard: {
        id: "standard",
        name: "Standard",
        description: "Balanced everyday Zuvo social experience",
        icon: "compass",
        enabledModules: ["feed", "explore", "stories", "shorts", "chat", "voice_notes", "ai_companion"],
        pinnedNav: ["feed", "explore", "shorts", "chat"],
        homeWidgets: { storyBar: true, notesStrip: false, forYouFeed: true, trendingTags: true, nearbyListings: false },
        linkedThemePresetId: "noir",
        isBuiltin: true,
    },
    insta: {
        id: "insta",
        name: "Insta Style",
        description: "Visual feed, Stories, Shorts, Live, and expressive DMs",
        icon: "camera",
        enabledModules: ["feed", "explore", "stories", "shorts", "live", "chat", "calls", "voice_notes", "notes"],
        pinnedNav: ["feed", "explore", "shorts", "chat"],
        homeWidgets: { storyBar: true, notesStrip: true, forYouFeed: true, trendingTags: true, nearbyListings: false },
        linkedThemePresetId: "noir",
        isBuiltin: true,
    },
    snapchat: {
        id: "snapchat",
        name: "Snapchat Style",
        description: "Camera-first Stories, Chats, Voice/Video Calls & Notes",
        icon: "ghost",
        enabledModules: ["stories", "chat", "calls", "voice_notes", "notes"],
        pinnedNav: ["chat", "stories"],
        homeWidgets: { storyBar: true, notesStrip: true, forYouFeed: false, trendingTags: false, nearbyListings: false },
        linkedThemePresetId: "oled",
        isBuiltin: true,
    },
    twitter_x: {
        id: "twitter_x",
        name: "X / Microblog Style",
        description: "Fast posts, trends, communities, AI context, and chat",
        icon: "at-sign",
        enabledModules: ["feed", "explore", "communities", "live", "chat", "ai_companion"],
        pinnedNav: ["feed", "explore", "communities", "chat"],
        homeWidgets: { storyBar: false, notesStrip: false, forYouFeed: true, trendingTags: true, nearbyListings: false },
        linkedThemePresetId: "oled",
        isBuiltin: true,
    },
    business: {
        id: "business",
        name: "Business / LinkedIn",
        description: "Career profiles, company pages, team RBAC, jobs, and chat",
        icon: "briefcase",
        enabledModules: ["feed", "explore", "ic_profile", "business_tools", "jobs", "communities", "chat", "calls", "ai_companion"],
        pinnedNav: ["feed", "jobs", "communities", "chat"],
        homeWidgets: { storyBar: false, notesStrip: false, forYouFeed: true, trendingTags: true, nearbyListings: false },
        linkedThemePresetId: "nord",
        isBuiltin: true,
    },
    marketplace: {
        id: "marketplace",
        name: "Marketplace / OLX",
        description: "Focused local sell, rent, services & buyer-seller chat",
        icon: "shopping-bag",
        enabledModules: ["marketplace", "explore", "chat", "calls"],
        pinnedNav: ["marketplace", "explore", "chat"],
        homeWidgets: { storyBar: false, notesStrip: false, forYouFeed: false, trendingTags: false, nearbyListings: true },
        linkedThemePresetId: "noir",
        isBuiltin: true,
    },
    all: {
        id: "all",
        name: "Everything (All-in-One)",
        description: "Every Zuvo vertical unlocked in one super-app",
        icon: "layers",
        enabledModules: [
            "feed", "explore", "stories", "shorts", "live",
            "chat", "calls", "voice_notes", "communities",
            "marketplace", "jobs", "ic_profile", "business_tools", "notes", "ai_companion",
        ],
        pinnedNav: ["feed", "explore", "shorts", "chat", "marketplace"],
        homeWidgets: { storyBar: true, notesStrip: true, forYouFeed: true, trendingTags: true, nearbyListings: true },
        linkedThemePresetId: "noir",
        isBuiltin: true,
    },
};

export const DEFAULT_WORKSPACE_CONFIG: WorkspaceConfig = {
    activePresetId: "standard",
    enabledModules: [...BUILTIN_PRESETS.standard.enabledModules],
    pinnedNav: [...BUILTIN_PRESETS.standard.pinnedNav],
    homeWidgets: { ...BUILTIN_PRESETS.standard.homeWidgets },
    onboardingCompletedModules: false,
};

const VALID_MODULE_SET = new Set<string>(MODULE_MANIFEST.map((m) => m.id));

export function normalizeWorkspaceConfig(raw?: Partial<WorkspaceConfig> | null): WorkspaceConfig {
    if (!raw || typeof raw !== "object") {
        return {
            ...DEFAULT_WORKSPACE_CONFIG,
            enabledModules: [...DEFAULT_WORKSPACE_CONFIG.enabledModules],
            pinnedNav: [...DEFAULT_WORKSPACE_CONFIG.pinnedNav],
            homeWidgets: { ...DEFAULT_WORKSPACE_CONFIG.homeWidgets },
        };
    }
    const enabled = Array.isArray(raw.enabledModules)
        ? Array.from(new Set(raw.enabledModules.filter((m): m is ModuleId => VALID_MODULE_SET.has(m))))
        : [...DEFAULT_WORKSPACE_CONFIG.enabledModules];

    const finalEnabled: ModuleId[] = enabled.length > 0 ? enabled : ["feed"];
    const enabledSet = new Set<string>(finalEnabled);
    const pinnedNav = Array.isArray(raw.pinnedNav)
        ? Array.from(new Set(raw.pinnedNav.filter((m) => enabledSet.has(m))))
        : DEFAULT_WORKSPACE_CONFIG.pinnedNav.filter((m) => enabledSet.has(m));

    return {
        activePresetId: typeof raw.activePresetId === "string" && raw.activePresetId.trim() ? raw.activePresetId : "custom",
        enabledModules: finalEnabled,
        pinnedNav,
        homeWidgets: {
            ...DEFAULT_WORKSPACE_CONFIG.homeWidgets,
            ...(raw.homeWidgets && typeof raw.homeWidgets === "object" ? raw.homeWidgets : {}),
        },
        onboardingCompletedModules: Boolean(raw.onboardingCompletedModules),
    };
}
