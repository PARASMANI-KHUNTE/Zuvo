export interface ChatTheme {
  presetId: string;
  name: string;
  accentColor: string;
  senderBubbleColor: string;
  senderTextColor: string;
  receiverBubbleColor: string;
  receiverTextColor: string;
  wallpaperType: 'solid' | 'gradient' | 'pattern' | 'image';
  wallpaperValue: string;
  wallpaperBlur: boolean;
  quickEmoji: string;
}

export const CHAT_THEME_PRESETS: ChatTheme[] = [
  {
    presetId: 'default',
    name: 'Default Noir',
    accentColor: '#FFFFFF',
    senderBubbleColor: '#FFFFFF',
    senderTextColor: '#09090B',
    receiverBubbleColor: '#18181B',
    receiverTextColor: '#FAFAFA',
    wallpaperType: 'solid',
    wallpaperValue: '#09090B',
    wallpaperBlur: false,
    quickEmoji: '❤️',
  },
  {
    presetId: 'midnight_ocean',
    name: 'Deep Ocean',
    accentColor: '#38BDF8',
    senderBubbleColor: '#0284C7',
    senderTextColor: '#FFFFFF',
    receiverBubbleColor: '#0F172A',
    receiverTextColor: '#E2E8F0',
    wallpaperType: 'gradient',
    wallpaperValue: '#041827',
    wallpaperBlur: false,
    quickEmoji: '🌊',
  },
  {
    presetId: 'sunset_glow',
    name: 'Rose Sunset',
    accentColor: '#FB7185',
    senderBubbleColor: '#E11D48',
    senderTextColor: '#FFFFFF',
    receiverBubbleColor: '#1F1218',
    receiverTextColor: '#FFE4E6',
    wallpaperType: 'gradient',
    wallpaperValue: '#1B0B14',
    wallpaperBlur: false,
    quickEmoji: '🔥',
  },
  {
    presetId: 'forest_zen',
    name: 'Emerald Forest',
    accentColor: '#10B981',
    senderBubbleColor: '#059669',
    senderTextColor: '#FFFFFF',
    receiverBubbleColor: '#0A1F18',
    receiverTextColor: '#D1FAE5',
    wallpaperType: 'gradient',
    wallpaperValue: '#031E16',
    wallpaperBlur: false,
    quickEmoji: '🌿',
  },
  {
    presetId: 'royal_dusk',
    name: 'Lavender Dusk',
    accentColor: '#A78BFA',
    senderBubbleColor: '#7C3AED',
    senderTextColor: '#FFFFFF',
    receiverBubbleColor: '#1B1330',
    receiverTextColor: '#EDE9FE',
    wallpaperType: 'gradient',
    wallpaperValue: '#130B28',
    wallpaperBlur: false,
    quickEmoji: '✨',
  },
  {
    presetId: 'gold_hour',
    name: 'Warm Gold',
    accentColor: '#F59E0B',
    senderBubbleColor: '#D97706',
    senderTextColor: '#FFFFFF',
    receiverBubbleColor: '#1C1408',
    receiverTextColor: '#FEF3C7',
    wallpaperType: 'gradient',
    wallpaperValue: '#1A1105',
    wallpaperBlur: false,
    quickEmoji: '⚡',
  },
];

export const DEFAULT_CHAT_THEME = CHAT_THEME_PRESETS[0];

export const CHAT_QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '🙏', '👍'];

export function resolveChatTheme(raw?: Partial<ChatTheme> | null): ChatTheme {
  if (!raw || !raw.presetId) return DEFAULT_CHAT_THEME;
  const base = CHAT_THEME_PRESETS.find((t) => t.presetId === raw.presetId) || DEFAULT_CHAT_THEME;
  return {
    ...base,
    ...raw,
    // Extract solid fallback if CSS gradient was synced from Web
    wallpaperValue:
      raw.wallpaperValue && raw.wallpaperValue.startsWith('linear-gradient')
        ? base.wallpaperValue
        : raw.wallpaperValue || base.wallpaperValue,
  };
}
