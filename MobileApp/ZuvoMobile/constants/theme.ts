import { Platform } from 'react-native';

const tintColorLight = '#09090B';
const tintColorDark = '#FFFFFF';

export type ThemeMode = 'dark' | 'light';
export type ThemeDensity = 'compact' | 'comfortable';
export type ThemeRadius = 'sharp' | 'rounded' | 'pill';
export type ThemeFontScale = 'sm' | 'md' | 'lg';

export interface AppThemeConfig {
  presetId: string;
  mode: ThemeMode;
  accentHex: string | null;
  density: ThemeDensity;
  radius: ThemeRadius;
  fontScale: ThemeFontScale;
  contrastForeground?: string;
}

export interface ZuvoThemeTokens {
  id: string;
  name: string;
  mode: ThemeMode;
  background: string;
  surface: string;
  surfaceSubtle: string;
  surfaceElevated: string;
  border: string;
  borderStrong: string;
  primary: string;
  primaryDark: string;
  primaryForeground: string;
  secondary: string;
  muted: string;
  accent: string;
  danger: string;
  success: string;
  info: string;
  radiusCard: number;
  fontScaleFactor: number;
}

export const APP_THEME_PRESETS: Record<string, ZuvoThemeTokens> = {
  noir: {
    id: 'noir',
    name: 'Zuvo Noir',
    mode: 'dark',
    background: '#0A0A0B',
    surface: '#111113',
    surfaceSubtle: '#18181B',
    surfaceElevated: '#1F1F23',
    border: 'rgba(255, 255, 255, 0.08)',
    borderStrong: 'rgba(255, 255, 255, 0.14)',
    primary: '#FFFFFF',
    primaryDark: '#E4E4E7',
    primaryForeground: '#09090B',
    secondary: '#A1A1AA',
    muted: '#71717A',
    accent: '#E4E4E7',
    danger: '#EF4444',
    success: '#22C55E',
    info: '#3B82F6',
    radiusCard: 16,
    fontScaleFactor: 1,
  },
  oled: {
    id: 'oled',
    name: 'OLED Pitch',
    mode: 'dark',
    background: '#000000',
    surface: '#09090B',
    surfaceSubtle: '#121215',
    surfaceElevated: '#18181B',
    border: 'rgba(255, 255, 255, 0.1)',
    borderStrong: 'rgba(255, 255, 255, 0.18)',
    primary: '#FFFFFF',
    primaryDark: '#E4E4E7',
    primaryForeground: '#000000',
    secondary: '#A1A1AA',
    muted: '#71717A',
    accent: '#F4F4F5',
    danger: '#EF4444',
    success: '#22C55E',
    info: '#3B82F6',
    radiusCard: 16,
    fontScaleFactor: 1,
  },
  daylight: {
    id: 'daylight',
    name: 'Daylight Clean',
    mode: 'light',
    background: '#F8FAFC',
    surface: '#FFFFFF',
    surfaceSubtle: '#F1F5F9',
    surfaceElevated: '#E2E8F0',
    border: 'rgba(15, 23, 42, 0.1)',
    borderStrong: 'rgba(15, 23, 42, 0.18)',
    primary: '#09090B',
    primaryDark: '#27272A',
    primaryForeground: '#FFFFFF',
    secondary: '#475569',
    muted: '#64748B',
    accent: '#18181B',
    danger: '#DC2626',
    success: '#16A34A',
    info: '#2563EB',
    radiusCard: 16,
    fontScaleFactor: 1,
  },
  nord: {
    id: 'nord',
    name: 'Nord Slate',
    mode: 'dark',
    background: '#0F172A',
    surface: '#1E293B',
    surfaceSubtle: '#273549',
    surfaceElevated: '#334155',
    border: 'rgba(148, 163, 184, 0.16)',
    borderStrong: 'rgba(148, 163, 184, 0.28)',
    primary: '#38BDF8',
    primaryDark: '#0284C7',
    primaryForeground: '#09090B',
    secondary: '#94A3B8',
    muted: '#64748B',
    accent: '#7DD3FC',
    danger: '#F87171',
    success: '#34D399',
    info: '#60A5FA',
    radiusCard: 16,
    fontScaleFactor: 1,
  },
  emerald: {
    id: 'emerald',
    name: 'Midnight Emerald',
    mode: 'dark',
    background: '#07110D',
    surface: '#0D1B15',
    surfaceSubtle: '#13261E',
    surfaceElevated: '#1A3328',
    border: 'rgba(16, 185, 129, 0.18)',
    borderStrong: 'rgba(16, 185, 129, 0.3)',
    primary: '#10B981',
    primaryDark: '#059669',
    primaryForeground: '#04120C',
    secondary: '#9CA3AF',
    muted: '#6B7280',
    accent: '#34D399',
    danger: '#EF4444',
    success: '#22C55E',
    info: '#38BDF8',
    radiusCard: 16,
    fontScaleFactor: 1,
  },
  rose: {
    id: 'rose',
    name: 'Rose Quartz',
    mode: 'dark',
    background: '#130A0E',
    surface: '#1C1016',
    surfaceSubtle: '#26161E',
    surfaceElevated: '#331D28',
    border: 'rgba(251, 113, 133, 0.18)',
    borderStrong: 'rgba(251, 113, 133, 0.3)',
    primary: '#FB7185',
    primaryDark: '#E11D48',
    primaryForeground: '#140408',
    secondary: '#BCA3AC',
    muted: '#8C6F79',
    accent: '#FDA4AF',
    danger: '#F43F5E',
    success: '#34D399',
    info: '#60A5FA',
    radiusCard: 16,
    fontScaleFactor: 1,
  },
  violet: {
    id: 'violet',
    name: 'Cyber Violet',
    mode: 'dark',
    background: '#0B0914',
    surface: '#131022',
    surfaceSubtle: '#1C1732',
    surfaceElevated: '#251E42',
    border: 'rgba(167, 139, 250, 0.18)',
    borderStrong: 'rgba(167, 139, 250, 0.3)',
    primary: '#A78BFA',
    primaryDark: '#7C3AED',
    primaryForeground: '#090614',
    secondary: '#A5A0BD',
    muted: '#746D8F',
    accent: '#C4B5FD',
    danger: '#EF4444',
    success: '#34D399',
    info: '#60A5FA',
    radiusCard: 16,
    fontScaleFactor: 1,
  },
};

export const DEFAULT_APP_THEME: AppThemeConfig = {
  presetId: 'noir',
  mode: 'dark',
  accentHex: null,
  density: 'comfortable',
  radius: 'rounded',
  fontScale: 'md',
  contrastForeground: '#09090B',
};

export function computeContrastForeground(hex: string): '#09090B' | '#FFFFFF' {
  if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex.trim())) {
    return '#09090B';
  }
  const clean = hex.trim().slice(1);
  const channels = [0, 2, 4].map((offset) => {
    const val = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return val <= 0.03928 ? val / 12.92 : Math.pow((val + 0.055) / 1.055, 2.4);
  });
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return luminance > 0.35 ? '#09090B' : '#FFFFFF';
}

export function resolveMobileTheme(config?: Partial<AppThemeConfig> | null): {
  config: AppThemeConfig;
  theme: ZuvoThemeTokens;
} {
  const src = config || {};
  const preset = APP_THEME_PRESETS[src.presetId || ''] || APP_THEME_PRESETS.noir;
  const mode: ThemeMode = src.mode === 'light' || src.mode === 'dark' ? src.mode : preset.mode;
  const accentHex =
    typeof src.accentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(src.accentHex.trim())
      ? src.accentHex.trim().toUpperCase()
      : null;
  const density: ThemeDensity = src.density === 'compact' ? 'compact' : 'comfortable';
  const radius: ThemeRadius =
    src.radius === 'sharp' || src.radius === 'pill' ? src.radius : 'rounded';
  const fontScale: ThemeFontScale =
    src.fontScale === 'sm' || src.fontScale === 'lg' ? src.fontScale : 'md';

  const basePolarity =
    mode === 'light'
      ? APP_THEME_PRESETS.daylight
      : preset.mode === 'light'
        ? APP_THEME_PRESETS.noir
        : preset;

  const primary = accentHex || preset.primary;
  const primaryForeground = accentHex ? computeContrastForeground(accentHex) : preset.primaryForeground;
  const radiusCard = radius === 'sharp' ? 8 : radius === 'pill' ? 22 : 16;
  const fontScaleFactor = fontScale === 'sm' ? 0.92 : fontScale === 'lg' ? 1.12 : 1;

  const theme: ZuvoThemeTokens = {
    ...basePolarity,
    id: preset.id,
    name: preset.name,
    mode,
    primary,
    primaryDark: accentHex || (mode === preset.mode ? preset.primaryDark : basePolarity.primaryDark),
    primaryForeground,
    accent: accentHex || (mode === preset.mode ? preset.accent : basePolarity.accent),
    radiusCard,
    fontScaleFactor,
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
    theme,
  };
}

/**
 * Default Zuvo dark-first design tokens matching Web/tailwind.config.ts.
 */
export const ZuvoTheme = {
  background: '#0A0A0B',
  surface: '#111113',
  surfaceSubtle: '#18181B',
  surfaceElevated: '#1F1F23',
  border: 'rgba(255, 255, 255, 0.08)',
  borderStrong: 'rgba(255, 255, 255, 0.14)',
  primary: '#FFFFFF',
  primaryDark: '#E4E4E7',
  primaryForeground: '#09090B',
  secondary: '#A1A1AA',
  muted: '#71717A',
  accent: '#E4E4E7',
  danger: '#EF4444',
  success: '#22C55E',
  info: '#3B82F6',
} as const;

export const Colors = {
  light: {
    text: '#09090B',
    background: '#FFFFFF',
    tint: tintColorLight,
    icon: '#71717A',
    tabIconDefault: '#71717A',
    tabIconSelected: tintColorLight,
  },
  dark: {
    text: '#FFFFFF',
    background: ZuvoTheme.background,
    tint: tintColorDark,
    icon: ZuvoTheme.secondary,
    tabIconDefault: ZuvoTheme.muted,
    tabIconSelected: tintColorDark,
  },
};

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    rounded: "'SF Pro Rounded', 'Hiragino Maru Gothic ProN', Meiryo, 'MS PGothic', sans-serif",
    mono: "SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace",
  },
});
