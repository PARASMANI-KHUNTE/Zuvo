const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const { createState, parseState, isAllowedMobileRedirectUri, DEFAULT_MOBILE_REDIRECT_URI } = require("../services/auth/src/utils/oauthState");

describe("OAuth State & Redirect Allow-list", () => {
    const originalSecret = process.env.OAUTH_STATE_SECRET;
    const originalUris = process.env.OAUTH_MOBILE_REDIRECT_URIS;

    beforeEach(() => {
        process.env.OAUTH_STATE_SECRET = "test-oauth-state-secret";
        process.env.OAUTH_MOBILE_REDIRECT_URIS = "zuvomobile://auth/callback,zuvostage://auth/callback";
    });

    afterEach(() => {
        if (originalSecret === undefined) delete process.env.OAUTH_STATE_SECRET;
        else process.env.OAUTH_STATE_SECRET = originalSecret;
        if (originalUris === undefined) delete process.env.OAUTH_MOBILE_REDIRECT_URIS;
        else process.env.OAUTH_MOBILE_REDIRECT_URIS = originalUris;
    });

    it("accepts a state created by the server", () => {
        const state = createState({ platform: "mobile", redirectUri: "zuvostage://auth/callback" });
        const parsed = parseState(state);

        assert.strictEqual(parsed.valid, true);
        assert.strictEqual(parsed.platform, "mobile");
        assert.strictEqual(parsed.redirect_uri, "zuvostage://auth/callback");
    });

    it("defaults to the built-in mobile callback", () => {
        const parsed = parseState(createState({ platform: "mobile" }));

        assert.strictEqual(parsed.valid, true);
        assert.strictEqual(parsed.redirect_uri, null);
        assert.strictEqual(DEFAULT_MOBILE_REDIRECT_URI, "zuvomobile://auth/callback");
    });

    it("rejects tampered state", () => {
        const [payload, signature] = createState({ platform: "mobile" }).split(".");
        const tamperedPayload = (payload[0] === "A" ? "B" : "A") + payload.slice(1);

        assert.strictEqual(parseState(`${tamperedPayload}.${signature}`).valid, false);
    });

    it("rejects state signed with a different secret", () => {
        process.env.OAUTH_STATE_SECRET = "another-secret";
        const state = createState({ platform: "mobile" });

        process.env.OAUTH_STATE_SECRET = "test-oauth-state-secret";
        assert.strictEqual(parseState(state).valid, false);
    });

    it("rejects expired state", () => {
        const payload = Buffer.from(JSON.stringify({
            platform: "mobile",
            redirect_uri: null,
            nonce: "nonce",
            iat: Date.now() - (11 * 60 * 1000)
        })).toString("base64url");
        const signature = crypto.createHmac("sha256", "test-oauth-state-secret").update(payload).digest("base64url");

        assert.strictEqual(parseState(`${payload}.${signature}`).valid, false);
    });

    it("rejects an attacker-controlled redirect URI even when signed", () => {
        const payload = Buffer.from(JSON.stringify({
            platform: "mobile",
            redirect_uri: "https://evil.example",
            nonce: "nonce",
            iat: Date.now()
        })).toString("base64url");
        const signature = crypto.createHmac("sha256", "test-oauth-state-secret").update(payload).digest("base64url");

        assert.strictEqual(parseState(`${payload}.${signature}`).valid, false);
        assert.strictEqual(isAllowedMobileRedirectUri("https://evil.example"), false);
    });

    it("refuses to create state with a non-allow-listed redirect URI", () => {
        assert.throws(
            () => createState({ platform: "mobile", redirectUri: "https://evil.example" }),
            /not allow-listed/
        );
    });
});
