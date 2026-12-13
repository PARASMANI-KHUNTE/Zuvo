const CHAT_THEME_PRESETS = {
    default: {
        presetId: "default",
        name: "Default Noir",
        accentColor: "#FFFFFF",
        senderBubbleColor: "#FFFFFF",
        senderTextColor: "#09090B",
        receiverBubbleColor: "#18181B",
        receiverTextColor: "#FAFAFA",
        wallpaperType: "solid",
        wallpaperValue: "#09090B",
        wallpaperBlur: false,
        quickEmoji: "❤️",
    },
    midnight_ocean: {
        presetId: "midnight_ocean",
        name: "Deep Ocean",
        accentColor: "#38BDF8",
        senderBubbleColor: "#0284C7",
        senderTextColor: "#FFFFFF",
        receiverBubbleColor: "#0F172A",
        receiverTextColor: "#E2E8F0",
        wallpaperType: "gradient",
        wallpaperValue: "linear-gradient(135deg, #020617 0%, #0c4a6e 100%)",
        wallpaperBlur: false,
        quickEmoji: "🌊",
    },
    sunset_glow: {
        presetId: "sunset_glow",
        name: "Rose Sunset",
        accentColor: "#FB7185",
        senderBubbleColor: "#E11D48",
        senderTextColor: "#FFFFFF",
        receiverBubbleColor: "#1F1218",
        receiverTextColor: "#FFE4E6",
        wallpaperType: "gradient",
        wallpaperValue: "linear-gradient(135deg, #180914 0%, #4c0519 100%)",
        wallpaperBlur: false,
        quickEmoji: "🔥",
    },
    forest_zen: {
        presetId: "forest_zen",
        name: "Emerald Forest",
        accentColor: "#10B981",
        senderBubbleColor: "#059669",
        senderTextColor: "#FFFFFF",
        receiverBubbleColor: "#0A1F18",
        receiverTextColor: "#D1FAE5",
        wallpaperType: "gradient",
        wallpaperValue: "linear-gradient(135deg, #022c22 0%, #064e3b 100%)",
        wallpaperBlur: false,
        quickEmoji: "🌿",
    },
    royal_dusk: {
        presetId: "royal_dusk",
        name: "Lavender Dusk",
        accentColor: "#A78BFA",
        senderBubbleColor: "#7C3AED",
        senderTextColor: "#FFFFFF",
        receiverBubbleColor: "#1B1330",
        receiverTextColor: "#EDE9FE",
        wallpaperType: "gradient",
        wallpaperValue: "linear-gradient(135deg, #0f0720 0%, #2e1065 100%)",
        wallpaperBlur: false,
        quickEmoji: "✨",
    },
    gold_hour: {
        presetId: "gold_hour",
        name: "Warm Gold",
        accentColor: "#F59E0B",
        senderBubbleColor: "#D97706",
        senderTextColor: "#FFFFFF",
        receiverBubbleColor: "#1C1408",
        receiverTextColor: "#FEF3C7",
        wallpaperType: "gradient",
        wallpaperValue: "linear-gradient(135deg, #1a1004 0%, #451a03 100%)",
        wallpaperBlur: false,
        quickEmoji: "⚡",
    },
};

const VALID_HEX = /^#[0-9a-fA-F]{6}$/;
const VALID_WALLPAPER_TYPES = new Set(["solid", "gradient", "pattern", "image"]);

function normalizeChatTheme(raw = {}, updatedBy = null) {
    const requestedPreset =
        raw && typeof raw.presetId === "string" && CHAT_THEME_PRESETS[raw.presetId]
            ? raw.presetId
            : "default";
    const base = CHAT_THEME_PRESETS[requestedPreset];

    const pickColor = (val, fallback) =>
        typeof val === "string" && VALID_HEX.test(val.trim()) ? val.trim().toUpperCase() : fallback;

    return {
        presetId: requestedPreset,
        name: base.name,
        accentColor: pickColor(raw?.accentColor, base.accentColor),
        senderBubbleColor: pickColor(raw?.senderBubbleColor, base.senderBubbleColor),
        senderTextColor: pickColor(raw?.senderTextColor, base.senderTextColor),
        receiverBubbleColor: pickColor(raw?.receiverBubbleColor, base.receiverBubbleColor),
        receiverTextColor: pickColor(raw?.receiverTextColor, base.receiverTextColor),
        wallpaperType: VALID_WALLPAPER_TYPES.has(raw?.wallpaperType) ? raw.wallpaperType : base.wallpaperType,
        wallpaperValue:
            typeof raw?.wallpaperValue === "string" && raw.wallpaperValue.trim().length > 0 && raw.wallpaperValue.length <= 400
                ? raw.wallpaperValue.trim()
                : base.wallpaperValue,
        wallpaperBlur: typeof raw?.wallpaperBlur === "boolean" ? raw.wallpaperBlur : base.wallpaperBlur,
        quickEmoji:
            typeof raw?.quickEmoji === "string" && raw.quickEmoji.trim().length > 0 && raw.quickEmoji.trim().length <= 16
                ? raw.quickEmoji.trim()
                : base.quickEmoji,
        updatedBy: updatedBy || raw?.updatedBy || null,
        updatedAt: new Date(),
    };
}

module.exports = {
    CHAT_THEME_PRESETS,
    normalizeChatTheme,
};
