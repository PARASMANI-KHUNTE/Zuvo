const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const axios = require("axios");

function getLiveKitConfig(env = process.env) {
    const isProd = env.NODE_ENV === "production";
    const apiKey = env.LIVEKIT_API_KEY || (isProd ? "" : "devkey");
    const apiSecret = env.LIVEKIT_API_SECRET || (isProd ? "" : "devsecretdevsecretdevsecretdevsecret");
    if (isProd && (!apiKey || !apiSecret)) {
        throw new Error("LIVEKIT_API_KEY and LIVEKIT_API_SECRET must be configured in production");
    }
    return {
        apiKey,
        apiSecret,
        internalUrl: env.LIVEKIT_URL || "http://localhost:7880",
        publicUrl: env.LIVEKIT_PUBLIC_URL || "ws://localhost:7880",
        hlsBaseUrl: env.HLS_CDN_BASE_URL || env.MEDIA_PUBLIC_BASE_URL || (isProd ? "" : "http://localhost:5000"),
    };
}

/**
 * Mints a LiveKit-compatible JWT access token scoped by room & publish capability.
 */
function mintLiveKitToken(
    { identity, name = "", roomName, canPublish = false, canSubscribe = true, metadata = "" },
    env = process.env
) {
    const { apiKey, apiSecret } = getLiveKitConfig(env);
    const now = Math.floor(Date.now() / 1000);
    const payload = {
        iss: apiKey,
        sub: String(identity),
        name: String(name || identity),
        nbf: now - 5,
        exp: now + 60 * 60 * 2,
        metadata: String(metadata || ""),
        video: {
            roomJoin: true,
            room: String(roomName),
            canPublish: Boolean(canPublish),
            canSubscribe: Boolean(canSubscribe),
            canPublishData: true,
        },
    };
    return jwt.sign(payload, apiSecret, { algorithm: "HS256" });
}

function timingSafeEqualStrings(a, b) {
    const bufA = Buffer.from(String(a || ""), "utf8");
    const bufB = Buffer.from(String(b || ""), "utf8");
    if (bufA.length !== bufB.length || bufA.length === 0) return false;
    return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies a LiveKit webhook Bearer JWT + SHA-256 body hash in constant time.
 */
function verifyLiveKitWebhook(rawBody, authHeader, env = process.env) {
    try {
        const { apiKey, apiSecret } = getLiveKitConfig(env);
        const token = String(authHeader || "").replace(/^Bearer\s+/i, "").trim();
        const parts = token.split(".");
        if (parts.length !== 3) return { valid: false, reason: "Malformed JWT" };

        const [headerB64, payloadB64, sigB64] = parts;
        const expectedSig = crypto
            .createHmac("sha256", apiSecret)
            .update(`${headerB64}.${payloadB64}`)
            .digest("base64url");

        if (!timingSafeEqualStrings(sigB64, expectedSig)) {
            return { valid: false, reason: "Invalid signature" };
        }

        const claims = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
        if (claims.iss !== apiKey) {
            return { valid: false, reason: "Invalid issuer" };
        }
        if (claims.exp && claims.exp < Math.floor(Date.now() / 1000)) {
            return { valid: false, reason: "Expired token" };
        }

        const rawBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ""), "utf8");
        const bodySha256 = crypto.createHash("sha256").update(rawBuffer).digest("base64");
        if (!claims.sha256 || !timingSafeEqualStrings(claims.sha256, bodySha256)) {
            return { valid: false, reason: "Missing or mismatched body digest" };
        }

        const event = JSON.parse(rawBuffer.toString("utf8") || "{}");
        return { valid: true, event };
    } catch (err) {
        return { valid: false, reason: err.message };
    }
}

async function triggerHlsEgress(roomName, streamId, env = process.env) {
    const cfg = getLiveKitConfig(env);
    const defaultHls = `${cfg.hlsBaseUrl.replace(/\/$/, "")}/hls/${roomName}/index.m3u8`;
    if (env.LIVEKIT_EGRESS_ENABLED !== "true") {
        return { egressId: `local-${streamId}`, hlsUrl: "" };
    }
    try {
        const httpBase = cfg.internalUrl.replace(/^ws:/i, "http:").replace(/^wss:/i, "https:").replace(/\/$/, "");
        const adminToken = jwt.sign(
            { iss: cfg.apiKey, exp: Math.floor(Date.now() / 1000) + 120, video: { roomRecord: true } },
            cfg.apiSecret
        );
        const resp = await axios.post(
            `${httpBase}/twirp/livekit.Egress/StartRoomCompositeEgress`,
            {
                room_name: roomName,
                segment_outputs: [
                    {
                        filename_prefix: `hls/${roomName}/segment`,
                        playlist_name: `hls/${roomName}/index.m3u8`,
                    },
                ],
            },
            { headers: { Authorization: `Bearer ${adminToken}` }, timeout: 3000 }
        );
        return {
            egressId: resp.data?.egress_id || `egress-${streamId}`,
            hlsUrl: defaultHls,
        };
    } catch {
        return { egressId: "", hlsUrl: "" };
    }
}

module.exports = {
    getLiveKitConfig,
    mintLiveKitToken,
    verifyLiveKitWebhook,
    triggerHlsEgress,
};
