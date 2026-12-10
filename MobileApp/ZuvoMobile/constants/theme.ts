/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import { Platform } from 'react-native';

const tintColorLight = '#09090B';
const tintColorDark = '#FFFFFF';

/**
 * Shared Zuvo dark-first design tokens matching Web/tailwind.config.ts.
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
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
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
