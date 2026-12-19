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
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.startsWith("/")) {
        return trimmed;
    }
    if (trimmed.toLowerCase().startsWith("data:image/") && !trimmed.toLowerCase().startsWith("data:image/svg+xml")) {
        return trimmed;
    }
    return fallback;
}

export function safeHref(href: string | null | undefined, fallback = "#"): string {
    if (!href || typeof href !== "string") return fallback;
    const trimmed = href.trim();
    if (!trimmed) return fallback;
    if (trimmed.startsWith("/")) return trimmed;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "mailto:") {
            return parsed.toString();
        }
    } catch {
        // reject malformed or unsafe URLs
    }
    return fallback;
}
