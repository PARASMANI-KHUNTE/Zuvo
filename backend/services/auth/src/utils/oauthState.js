const crypto = require("crypto");

const DEFAULT_MOBILE_REDIRECT_URI = "zuvomobile://auth/callback";
const STATE_TTL_MS = 10 * 60 * 1000;
const CLOCK_SKEW_MS = 60 * 1000;

const stateSecret = () => process.env.OAUTH_STATE_SECRET || process.env.ACCESS_TOKEN_SECRET || process.env.JWT_SECRET;

const allowedMobileRedirectUris = () => {
    const configured = process.env.OAUTH_MOBILE_REDIRECT_URIS;
    const extra = configured ? configured.split(",").map(uri => uri.trim()).filter(Boolean) : [];
    return new Set([DEFAULT_MOBILE_REDIRECT_URI, ...extra]);
};

const isAllowedMobileRedirectUri = (uri) => typeof uri === "string" && allowedMobileRedirectUris().has(uri);

const sign = (payload) => crypto.createHmac("sha256", stateSecret()).update(payload).digest("base64url");

const createState = ({ platform, redirectUri = null }) => {
    const secret = stateSecret();
    if (!secret) throw new Error("OAuth state secret is not configured");

    if (redirectUri !== null && !isAllowedMobileRedirectUri(redirectUri)) {
        throw new Error("OAuth redirect_uri is not allow-listed");
    }

    const payload = Buffer.from(JSON.stringify({
        platform,
        redirect_uri: redirectUri,
        nonce: crypto.randomBytes(16).toString("hex"),
        iat: Date.now()
    })).toString("base64url");

    return `${payload}.${sign(payload)}`;
};

const parseState = (raw) => {
    const invalid = { valid: false, platform: "web", redirect_uri: null };

    if (!stateSecret() || typeof raw !== "string") return invalid;

    const [payload, signature] = raw.split(".");
    if (!payload || !signature) return invalid;

    const expected = Buffer.from(sign(payload), "base64url");
    const provided = Buffer.from(signature, "base64url");
    if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) return invalid;

    let state;
    try {
        state = JSON.parse(Buffer.from(payload, "base64url").toString());
    } catch {
        return invalid;
    }

    if (state.platform !== "web" && state.platform !== "mobile") return invalid;
    if (!Number.isFinite(state.iat)) return invalid;
    if (state.iat > Date.now() + CLOCK_SKEW_MS || Date.now() - state.iat > STATE_TTL_MS) return invalid;

    const redirectUri = state.redirect_uri === undefined ? null : state.redirect_uri;
    if (redirectUri !== null && !isAllowedMobileRedirectUri(redirectUri)) return invalid;

    return { valid: true, platform: state.platform, redirect_uri: redirectUri };
};

module.exports = {
    DEFAULT_MOBILE_REDIRECT_URI,
    createState,
    parseState,
    isAllowedMobileRedirectUri
};
