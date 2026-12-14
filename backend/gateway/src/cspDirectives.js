const helmet = require("helmet");

function parseOriginList(raw) {
    if (!raw || typeof raw !== "string") return [];
    return raw
        .split(",")
        .map((item) => item.trim())
        .filter((item) => item && item !== "*" && !item.includes("*"));
}

function toWebSocketOrigins(origins) {
    const out = [];
    for (const o of origins) {
        if (o.startsWith("https://")) out.push(`wss://${o.slice(8)}`);
        else if (o.startsWith("http://")) out.push(`ws://${o.slice(7)}`);
        else if (o.startsWith("ws://") || o.startsWith("wss://")) out.push(o);
    }
    return out;
}

function buildGatewayCspDirectives(env = process.env) {
    const baseDefaults = helmet.contentSecurityPolicy.getDefaultDirectives();

    const corsOrigins = parseOriginList(env.CORS_ORIGIN || "http://localhost:3000");
    const livekitOrigins = parseOriginList(env.LIVEKIT_PUBLIC_URL || env.LIVEKIT_URL || "ws://localhost:7880,http://localhost:7880");
    const mediaCdnOrigins = parseOriginList(env.MEDIA_CDN_ORIGINS || "");
    const hlsOrigins = parseOriginList(env.HLS_CDN_ORIGINS || "");

    const imgSrc = Array.from(
        new Set([
            "'self'",
            "data:",
            "blob:",
            "https://res.cloudinary.com",
            "https://api.dicebear.com",
            "https://lh3.googleusercontent.com",
            ...mediaCdnOrigins,
        ])
    );

    const mediaSrc = Array.from(
        new Set([
            "'self'",
            "data:",
            "blob:",
            "https://res.cloudinary.com",
            "http://localhost:7880",
            "http://localhost:5000",
            ...mediaCdnOrigins,
            ...hlsOrigins,
        ])
    );

    const connectSrc = Array.from(
        new Set([
            "'self'",
            "http://localhost:5000",
            "ws://localhost:5000",
            "http://localhost:7880",
            "ws://localhost:7880",
            ...corsOrigins,
            ...toWebSocketOrigins(corsOrigins),
            ...livekitOrigins,
            ...toWebSocketOrigins(livekitOrigins),
            ...mediaCdnOrigins,
            ...hlsOrigins,
        ])
    );

    return {
        ...baseDefaults,
        "img-src": imgSrc,
        "media-src": mediaSrc,
        "connect-src": connectSrc,
    };
}

module.exports = {
    parseOriginList,
    buildGatewayCspDirectives,
};
