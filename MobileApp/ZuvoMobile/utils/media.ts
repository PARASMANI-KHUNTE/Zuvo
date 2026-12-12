const PLACEHOLDER_MEDIA = new Set([
  'default-avatar.jpg',
  'default-avatar.png',
  'default-banner.jpg',
  'default-banner.png',
  'no-photo.jpg',
  'no-photo.png',
]);

/**
 * Returns a loadable React Native Image URI or undefined when the backend
 * stored a bare placeholder filename or empty value.
 */
export function safeImageUri(src?: string | null): string | undefined {
  if (typeof src !== 'string') return undefined;
  const trimmed = src.trim();
  if (!trimmed) return undefined;

  const bare = trimmed.replace(/^\/+/, '').toLowerCase();
  if (PLACEHOLDER_MEDIA.has(bare)) {
    return undefined;
  }

  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('file://') ||
    trimmed.startsWith('content://') ||
    trimmed.startsWith('data:')
  ) {
    return trimmed;
  }

  return undefined;
}
