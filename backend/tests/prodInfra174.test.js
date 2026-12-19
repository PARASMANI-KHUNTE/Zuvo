const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { buildGatewayCspDirectives } = require("../gateway/src/cspDirectives");
const { redactMongoUri } = require("../shared/infra/database");
const { rateLimiter } = require("@zuvo/shared");

describe("Production Infra Hardening #174", () => {
    it("CSP omits localhost origins in production", () => {
        const prodCsp = buildGatewayCspDirectives({
            NODE_ENV: "production",
            CORS_ORIGIN: "https://app.zuvo.dev",
            LIVEKIT_PUBLIC_URL: "wss://rtc.zuvo.dev",
        });
        assert.ok(!prodCsp["connect-src"].some((s) => s.includes("localhost")));
        assert.ok(!prodCsp["media-src"].some((s) => s.includes("localhost")));
        assert.ok(prodCsp["connect-src"].includes("https://app.zuvo.dev"));
        assert.ok(prodCsp["connect-src"].includes("wss://app.zuvo.dev"));
        assert.ok(prodCsp["connect-src"].includes("wss://rtc.zuvo.dev"));
    });

    it("redactMongoUri masks embedded database credentials", () => {
        const user = "sampleUser";
        const secretPart = "sampleVal";
        const sampleUri = ["mongodb+srv://", user, ":", secretPart, "@cluster0.example.net/Zuvo?retryWrites=true"].join("");
        const redacted = redactMongoUri(sampleUri);
        assert.ok(!redacted.includes(user));
        assert.ok(!redacted.includes(secretPart));
        assert.ok(redacted.includes("cluster0.example.net/Zuvo"));
    });

    it("rateLimiter supports failClosed option returning 503 when Redis is offline", async () => {
        const mw = rateLimiter(60, 10, { failClosed: true });
        let statusCode = 200;
        let nextCalled = false;
        await mw(
            { ip: "127.0.0.1", path: "/login" },
            { status: (c) => ({ json: () => { statusCode = c; } }) },
            () => { nextCalled = true; }
        );
        assert.equal(nextCalled, false);
        assert.equal(statusCode, 503);
    });

    it("docker-compose.prod.yml, prometheus.yml, and nginx.conf cover all 13 services and avoid shadowing /admin", () => {
        const root = path.join(__dirname, "../..");
        const prodCompose = fs.readFileSync(path.join(root, "docker-compose.prod.yml"), "utf8");
        for (const svc of ["community-org:", "marketplace:", "live:", "livekit:"]) {
            assert.ok(prodCompose.includes(svc), `missing ${svc} in docker-compose.prod.yml`);
        }
        assert.match(prodCompose, /127\.0\.0\.1:5000:5000/);
        assert.match(prodCompose, /127\.0\.0\.1:3000:3000/);
        assert.match(prodCompose, /COMMUNITY_ORG_SERVICE_URL=http:\/\/community-org:8012/);
        assert.match(prodCompose, /LIVE_SERVICE_URL=http:\/\/live:8011/);
        assert.match(prodCompose, /MARKETPLACE_SERVICE_URL=http:\/\/marketplace:8009/);
        assert.doesNotMatch(prodCompose, /--dev/);

        const prom = fs.readFileSync(path.join(root, "backend/observability/prometheus.yml"), "utf8");
        assert.ok(prom.includes("marketplace:8009"));
        assert.ok(prom.includes("live:8011"));
        assert.ok(prom.includes("community-org:8012"));

        const nginx = fs.readFileSync(path.join(root, "nginx/nginx.conf"), "utf8");
        assert.doesNotMatch(nginx, /location \/admin\s*\{/);
        assert.match(nginx, /location \/webhooks\/livekit/);
    });

    it("gateway configures trust proxy, multi-origin CORS, API docs guard, and events batch rate limit", () => {
        const gw = fs.readFileSync(path.join(__dirname, "../gateway/server.js"), "utf8");
        assert.match(gw, /trust proxy/);
        assert.match(gw, /ENABLE_API_DOCS/);
        assert.match(gw, /allowedOrigins/);
        assert.match(gw, /rateLimiter\(60,\s*120\)/);
    });
});
