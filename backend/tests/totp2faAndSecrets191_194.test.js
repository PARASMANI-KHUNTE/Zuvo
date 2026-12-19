const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const {
    base32Encode,
    base32Decode,
    generateTotpSecret,
    generateTotpCode,
    verifyTotpCode,
    buildOtpAuthUri,
} = require("../services/auth/src/utils/totp");

describe("TOTP 2FA (#191) and SecretManager Vault KV v2 (#194)", () => {
    it("encodes and decodes Base32 round-trip", () => {
        const input = Buffer.from("12345678901234567890", "utf8");
        const encoded = base32Encode(input);
        assert.equal(encoded, ["GEZDGNBV", "GY3TQOJQ", "GEZDGNBV", "GY3TQOJQ"].join(""));
        assert.deepEqual(base32Decode(encoded), input);
    });

    it("matches RFC 6238 SHA1 TOTP test vector", () => {
        const rfcVectorKey = base32Encode(Buffer.from("12345678901234567890", "utf8"));
        const code = generateTotpCode(rfcVectorKey, 59 * 1000, 30, 6);
        assert.equal(code, "287082");
    });

    it("generates secrets, verifies codes within time window, and rejects invalid codes", () => {
        const secret = generateTotpSecret();
        assert.ok(secret.length >= 32);
        const now = 1700000000000;
        const currentCode = generateTotpCode(secret, now);
        const prevStepCode = generateTotpCode(secret, now - 30000);
        const expiredCode = generateTotpCode(secret, now - 120000);

        assert.equal(verifyTotpCode(secret, currentCode, { timeMs: now }), true);
        assert.equal(verifyTotpCode(secret, prevStepCode, { timeMs: now }), true);
        assert.equal(verifyTotpCode(secret, expiredCode, { timeMs: now }), false);
        assert.equal(verifyTotpCode(secret, "000000", { timeMs: now }), currentCode === "000000");
        assert.equal(verifyTotpCode(secret, "abc", { timeMs: now }), false);
    });

    it("builds valid otpauth URI", () => {
        const sampleKey = base32Encode(Buffer.from("Hello!Test", "utf8"));
        const uri = buildOtpAuthUri({
            issuer: "Zuvo",
            accountName: "alex@example.com",
            secret: sampleKey,
        });
        assert.ok(uri.startsWith("otpauth://totp/"));
        assert.ok(uri.includes(`secret=${sampleKey}`));
        assert.ok(uri.includes("issuer=Zuvo"));
    });

    it("wires 2FA fields in User schema and 2FA endpoints in auth routes", () => {
        const userModelSrc = fs.readFileSync(
            path.join(__dirname, "../shared/domain/models/User.js"),
            "utf8"
        );
        assert.match(userModelSrc, /twoFactorEnabled/);
        assert.match(userModelSrc, /twoFactorSecret/);
        assert.match(userModelSrc, /twoFactorPendingSecret/);

        const authRoutesSrc = fs.readFileSync(
            path.join(__dirname, "../services/auth/src/routes/auth.js"),
            "utf8"
        );
        assert.match(authRoutesSrc, /\/2fa\/setup/);
        assert.match(authRoutesSrc, /\/2fa\/verify/);
        assert.match(authRoutesSrc, /\/2fa\/disable/);
    });

    it("SecretManager fetches from Vault KV v2 and falls back to ENV", async () => {
        const server = http.createServer((req, res) => {
            if (req.url === "/v1/secret/data/zuvo/prod" && req.headers["x-vault-token"] === "test-vault-tok") {
                res.writeHead(200, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ data: { data: { VAULT_ONLY_KEY: "from-vault-value" } } }));
                return;
            }
            res.writeHead(404, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ errors: [] }));
        });

        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        const { port } = server.address();

        const prevProvider = process.env.SECRET_PROVIDER;
        const prevAddr = process.env.VAULT_ADDR;
        const prevToken = process.env.VAULT_TOKEN;
        const prevPath = process.env.VAULT_SECRET_PATH;
        const prevEnvFallback = process.env.ENV_FALLBACK_KEY;

        try {
            process.env.SECRET_PROVIDER = "vault";
            process.env.VAULT_ADDR = `http://127.0.0.1:${port}`;
            process.env.VAULT_TOKEN = "test-vault-tok";
            process.env.VAULT_SECRET_PATH = "v1/secret/data/zuvo/prod";
            process.env.ENV_FALLBACK_KEY = "from-env-value";

            delete require.cache[require.resolve("../shared/infra/secrets")];
            const secrets = require("../shared/infra/secrets");
            secrets.cache.clear();

            const vaultVal = await secrets.getSecret("VAULT_ONLY_KEY");
            assert.equal(vaultVal, "from-vault-value");

            const envVal = await secrets.getSecret("ENV_FALLBACK_KEY");
            assert.equal(envVal, "from-env-value");
        } finally {
            if (prevProvider === undefined) delete process.env.SECRET_PROVIDER;
            else process.env.SECRET_PROVIDER = prevProvider;
            if (prevAddr === undefined) delete process.env.VAULT_ADDR;
            else process.env.VAULT_ADDR = prevAddr;
            if (prevToken === undefined) delete process.env.VAULT_TOKEN;
            else process.env.VAULT_TOKEN = prevToken;
            if (prevPath === undefined) delete process.env.VAULT_SECRET_PATH;
            else process.env.VAULT_SECRET_PATH = prevPath;
            if (prevEnvFallback === undefined) delete process.env.ENV_FALLBACK_KEY;
            else process.env.ENV_FALLBACK_KEY = prevEnvFallback;

            await new Promise((resolve) => server.close(resolve));
        }
    });
});
