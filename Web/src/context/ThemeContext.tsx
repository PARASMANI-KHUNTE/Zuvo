"use client";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import apiClient from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import {
    APP_THEME_PRESETS,
    AppThemeConfig,
    AppThemePreset,
    DEFAULT_APP_THEME,
    resolveEffectiveTheme,
} from "@/lib/theme";

const STORAGE_KEY = "zuvo_app_theme";

interface ThemeContextType {
    config: AppThemeConfig;
    tokens: AppThemePreset;
    presets: AppThemePreset[];
    saving: boolean;
    updateTheme: (patch: Partial<AppThemeConfig>) => Promise<void>;
    resetTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextType>({
    config: DEFAULT_APP_THEME,
    tokens: APP_THEME_PRESETS.noir,
    presets: Object.values(APP_THEME_PRESETS),
    saving: false,
    updateTheme: async () => {},
    resetTheme: async () => {},
});

export const useTheme = () => useContext(ThemeContext);

function applyThemeToDom(config: AppThemeConfig, tokens: AppThemePreset) {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    root.dataset.theme = config.mode;
    root.dataset.themePreset = config.presetId;
    root.dataset.density = config.density;
    root.dataset.radius = config.radius;
    root.dataset.fontScale = config.fontScale;

    root.style.setProperty("--background", tokens.background);
    root.style.setProperty("--foreground", tokens.mode === "light" ? "#09090B" : "#FAFAFA");
    root.style.setProperty("--surface", tokens.surface);
    root.style.setProperty("--surface-subtle", tokens.surfaceSubtle);
    root.style.setProperty("--surface-elevated", tokens.surfaceElevated);
    root.style.setProperty("--primary", tokens.primary);
    root.style.setProperty("--primary-dark", tokens.accent);
    root.style.setProperty("--primary-foreground", tokens.primaryForeground);
    root.style.setProperty("--secondary", tokens.secondary);
    root.style.setProperty("--muted", tokens.secondary);
    root.style.setProperty("--muted-dark", tokens.muted);
    root.style.setProperty("--accent", tokens.accent);
    root.style.setProperty("--border", tokens.border);
    root.style.setProperty(
        "--surface-glass",
        tokens.mode === "light" ? "rgba(255, 255, 255, 0.85)" : "rgba(17, 17, 19, 0.78)"
    );
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
    const { user, isAuthenticated, setUser } = useAuth();
    const [config, setConfig] = useState<AppThemeConfig>(() => {
        if (typeof window !== "undefined") {
            try {
                const raw = localStorage.getItem(STORAGE_KEY);
                if (raw) return resolveEffectiveTheme(JSON.parse(raw)).config;
            } catch {
                // ignore malformed storage
            }
        }
        return DEFAULT_APP_THEME;
    });
    const [saving, setSaving] = useState(false);

    // Sync from authenticated user payload when available
    useEffect(() => {
        if (user?.uiPreferences?.theme) {
            const { config: synced } = resolveEffectiveTheme(user.uiPreferences.theme);
            setConfig(synced);
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(synced));
            } catch {
                // ignore storage limits
            }
        }
    }, [user?.uiPreferences?.theme]);

    const resolved = useMemo(() => resolveEffectiveTheme(config), [config]);

    useEffect(() => {
        applyThemeToDom(resolved.config, resolved.tokens);
    }, [resolved]);

    const persistTheme = useCallback(
        async (nextPatch: Partial<AppThemeConfig>) => {
            const { config: nextConfig } = resolveEffectiveTheme({
                ...resolved.config,
                ...nextPatch,
            });
            setConfig(nextConfig);
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(nextConfig));
            } catch {
                // ignore
            }

            if (!isAuthenticated) return;
            setSaving(true);
            try {
                const res = await apiClient.put("/auth/theme", {
                    presetId: nextConfig.presetId,
                    mode: nextConfig.mode,
                    accentHex: nextConfig.accentHex,
                    density: nextConfig.density,
                    radius: nextConfig.radius,
                    fontScale: nextConfig.fontScale,
                });
                const serverTheme = res.data?.data;
                if (serverTheme && user) {
                    setUser({
                        ...user,
                        uiPreferences: {
                            ...(user.uiPreferences || {}),
                            theme: serverTheme,
                        },
                    });
                }
            } finally {
                setSaving(false);
            }
        },
        [resolved.config, isAuthenticated, user, setUser]
    );

    const resetTheme = useCallback(() => persistTheme(DEFAULT_APP_THEME), [persistTheme]);

    const value = useMemo<ThemeContextType>(
        () => ({
            config: resolved.config,
            tokens: resolved.tokens,
            presets: Object.values(APP_THEME_PRESETS),
            saving,
            updateTheme: persistTheme,
            resetTheme,
        }),
        [resolved, saving, persistTheme, resetTheme]
    );

    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
