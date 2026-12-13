import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../utils/api';
import { useAuth } from './AuthContext';
import {
  APP_THEME_PRESETS,
  AppThemeConfig,
  DEFAULT_APP_THEME,
  resolveMobileTheme,
  ZuvoThemeTokens,
} from '@/constants/theme';

const STORAGE_KEY = 'zuvo_mobile_app_theme';

interface ThemeContextType {
  config: AppThemeConfig;
  theme: ZuvoThemeTokens;
  presets: ZuvoThemeTokens[];
  saving: boolean;
  updateTheme: (patch: Partial<AppThemeConfig>) => Promise<void>;
  resetTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextType>({
  config: DEFAULT_APP_THEME,
  theme: APP_THEME_PRESETS.noir,
  presets: Object.values(APP_THEME_PRESETS),
  saving: false,
  updateTheme: async () => {},
  resetTheme: async () => {},
});

export const useZuvoTheme = () => useContext(ThemeContext);

export function ZuvoThemeProvider({ children }: { children: React.ReactNode }) {
  const { user, accessToken } = useAuth();
  const [config, setConfig] = useState<AppThemeConfig>(DEFAULT_APP_THEME);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw);
        setConfig(resolveMobileTheme(parsed).config);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user?.uiPreferences?.theme) {
      const { config: synced } = resolveMobileTheme(user.uiPreferences.theme);
      setConfig(synced);
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(synced)).catch(() => {});
    }
  }, [user?.uiPreferences?.theme]);

  const resolved = useMemo(() => resolveMobileTheme(config), [config]);

  const updateTheme = useCallback(
    async (patch: Partial<AppThemeConfig>) => {
      const { config: nextConfig } = resolveMobileTheme({
        ...resolved.config,
        ...patch,
      });
      setConfig(nextConfig);
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(nextConfig)).catch(() => {});

      if (!accessToken) return;
      setSaving(true);
      try {
        await api.put('/api/v1/auth/theme', {
          presetId: nextConfig.presetId,
          mode: nextConfig.mode,
          accentHex: nextConfig.accentHex,
          density: nextConfig.density,
          radius: nextConfig.radius,
          fontScale: nextConfig.fontScale,
        });
      } finally {
        setSaving(false);
      }
    },
    [resolved.config, accessToken]
  );

  const resetTheme = useCallback(() => updateTheme(DEFAULT_APP_THEME), [updateTheme]);

  const value = useMemo<ThemeContextType>(
    () => ({
      config: resolved.config,
      theme: resolved.theme,
      presets: Object.values(APP_THEME_PRESETS),
      saving,
      updateTheme,
      resetTheme,
    }),
    [resolved, saving, updateTheme, resetTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
