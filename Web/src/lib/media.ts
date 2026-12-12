const PLACEHOLDER_MEDIA = new Set([
    "default-avatar.jpg",
    "default-avatar.png",
    "default-banner.jpg",
    "default-banner.png",
    "no-photo.jpg",
    "no-photo.png",
]);

export function safeImageSrc(src: string | null | undefined, fallback: string): string {
    if (!src || typeof src !== "string") return fallback;
    const trimmed = src.trim();
    const bare = trimmed.replace(/^\/+/, "").toLowerCase();
    if (!trimmed || PLACEHOLDER_MEDIA.has(bare)) {
        return fallback;
    }
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.startsWith("/") || trimmed.startsWith("data:")) {
        return trimmed;
    }
    return fallback;
}
