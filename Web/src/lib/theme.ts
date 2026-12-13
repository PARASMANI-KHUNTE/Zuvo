export type ThemeMode = "dark" | "light";
export type ThemeDensity = "compact" | "comfortable";
export type ThemeRadius = "sharp" | "rounded" | "pill";
export type ThemeFontScale = "sm" | "md" | "lg";

export interface AppThemePreset {
    id: string;
    name: string;
    mode: ThemeMode;
    background: string;
    surface: string;
    surfaceSubtle: string;
    surfaceElevated: string;
    primary: string;
    primaryForeground: string;
    secondary: string;
    muted: string;
    accent: string;
    border: string;
}

export interface AppThemeConfig {
    presetId: string;
    mode: ThemeMode;
    accentHex: string | null;
    density: ThemeDensity;
    radius: ThemeRadius;
    fontScale: ThemeFontScale;
    contrastForeground?: string;
}

export const APP_THEME_PRESETS: Record<string, AppThemePreset> = {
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
        border: "rgba(255, 255, 255, 0.08)",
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
        border: "rgba(255, 255, 255, 0.1)",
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
        border: "rgba(15, 23, 42, 0.1)",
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
        border: "rgba(148, 163, 184, 0.16)",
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
        border: "rgba(16, 185, 129, 0.18)",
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
        border: "rgba(251, 113, 133, 0.18)",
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
        border: "rgba(167, 139, 250, 0.18)",
    },
};

export const DEFAULT_APP_THEME: AppThemeConfig = {
    presetId: "noir",
    mode: "dark",
    accentHex: null,
    density: "comfortable",
    radius: "rounded",
    fontScale: "md",
    contrastForeground: "#09090B",
};

export function computeContrastForeground(hex: string): "#09090B" | "#FFFFFF" {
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

export function resolveEffectiveTheme(config?: Partial<AppThemeConfig> | null): {
    config: AppThemeConfig;
    tokens: AppThemePreset;
} {
    const src = config || {};
    const preset = APP_THEME_PRESETS[src.presetId || ""] || APP_THEME_PRESETS.noir;
    const mode: ThemeMode = src.mode === "light" || src.mode === "dark" ? src.mode : preset.mode;
    const accentHex =
        typeof src.accentHex === "string" && /^#[0-9a-fA-F]{6}$/.test(src.accentHex.trim())
            ? src.accentHex.trim().toUpperCase()
            : null;
    const density: ThemeDensity = src.density === "compact" ? "compact" : "comfortable";
    const radius: ThemeRadius =
        src.radius === "sharp" || src.radius === "pill" ? src.radius : "rounded";
    const fontScale: ThemeFontScale =
        src.fontScale === "sm" || src.fontScale === "lg" ? src.fontScale : "md";

    const primary = accentHex || preset.primary;
    const primaryForeground = accentHex ? computeContrastForeground(accentHex) : preset.primaryForeground;

    // If mode overrides a dark/light preset, swap surface polarity cleanly while keeping primary
    const basePolarity = mode === "light" ? APP_THEME_PRESETS.daylight : preset.mode === "light" ? APP_THEME_PRESETS.noir : preset;

    const tokens: AppThemePreset = {
        ...basePolarity,
        id: preset.id,
        name: preset.name,
        mode,
        primary,
        primaryForeground,
        accent: accentHex || (mode === preset.mode ? preset.accent : basePolarity.accent),
    };

    return {
        config: {
            presetId: preset.id,
            mode,
            accentHex,
            density,
            radius,
            fontScale,
            contrastForeground: primaryForeground,
        },
        tokens,
    };
}
