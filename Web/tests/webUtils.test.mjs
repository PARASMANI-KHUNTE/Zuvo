import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.join(__dirname, "..");

function loadTsModule(relPath) {
    const fullPath = path.join(webRoot, relPath);
    const source = fs.readFileSync(fullPath, "utf8");
    const transpiled = ts.transpileModule(source, {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2020,
            esModuleInterop: true,
        },
    }).outputText;

    const mod = { exports: {} };
    const ctx = vm.createContext({
        module: mod,
        exports: mod.exports,
        require,
        URL,
        console,
        process,
    });
    vm.runInContext(transpiled, ctx, { filename: fullPath });
    return mod.exports;
}

describe("Web utility & security unit tests (#175)", () => {
    const media = loadTsModule("src/lib/media.ts");
    const dateUtils = loadTsModule("src/lib/date.ts");
    const chatThemes = loadTsModule("src/lib/chatThemes.ts");

    it("safeImageSrc allows https/relative/safe data images and blocks placeholders & SVG data URIs", () => {
        assert.equal(media.safeImageSrc("default-avatar.png", "/fallback.png"), "/fallback.png");
        assert.equal(media.safeImageSrc("data:image/svg+xml;base64,PHN2Zz4=", "/fallback.png"), "/fallback.png");
        assert.equal(media.safeImageSrc("javascript:alert(1)", "/fallback.png"), "/fallback.png");
        assert.equal(media.safeImageSrc("https://cdn.example.com/a.jpg", "/fallback.png"), "https://cdn.example.com/a.jpg");
        assert.equal(media.safeImageSrc("/images/logo.png", "/fallback.png"), "/images/logo.png");
        assert.equal(media.safeImageSrc("data:image/png;base64,iVBORw0KGgo=", "/fallback.png"), "data:image/png;base64,iVBORw0KGgo=");
    });

    it("safeHref allows http/https/mailto/relative URLs and blocks javascript:/data:", () => {
        assert.equal(media.safeHref("javascript:alert(1)"), "#");
        assert.equal(media.safeHref("data:text/html,<script>alert(1)</script>"), "#");
        assert.equal(media.safeHref("https://zuvo.dev/docs"), "https://zuvo.dev/docs");
        assert.equal(media.safeHref("mailto:support@zuvo.dev"), "mailto:support@zuvo.dev");
        assert.equal(media.safeHref("/marketplace/123"), "/marketplace/123");
    });

    it("safeFormatDate and safeFormatDistance handle invalid dates gracefully", () => {
        assert.equal(dateUtils.safeFormatDate("not-a-date", "yyyy", "N/A"), "N/A");
        assert.equal(dateUtils.safeFormatDate("2025-05-10T00:00:00.000Z", "yyyy", "N/A"), "2025");
        assert.equal(dateUtils.safeFormatDistance(null, true, "just now"), "just now");
    });

    it("resolveChatTheme falls back to default theme and merges partial overrides", () => {
        assert.equal(chatThemes.resolveChatTheme(null).presetId, "default");
        const ocean = chatThemes.resolveChatTheme({ presetId: "midnight_ocean", quickEmoji: "🐳" });
        assert.equal(ocean.name, "Deep Ocean");
        assert.equal(ocean.quickEmoji, "🐳");
    });

    it("Web critical fixes are wired cleanly across api, AuthContext, LiveKit, Messages, Edit, and MobileNav", () => {
        const apiSrc = fs.readFileSync(path.join(webRoot, "src/lib/api.ts"), "utf8");
        assert.match(apiSrc, /makeRequestId/);
        assert.match(apiSrc, /hasExplicitOrgHeader/);
        assert.match(apiSrc, /status === 401 \|\| status === 403/);
        assert.match(apiSrc, /hydrateActiveOrgContext\(false\)/);

        const authSrc = fs.readFileSync(path.join(webRoot, "src/context/AuthContext.tsx"), "utf8");
        assert.match(authSrc, /setActiveOrgContext\(null,\s*null\)/);

        const liveSrc = fs.readFileSync(path.join(webRoot, "src/app/live/[id]/page.tsx"), "utf8");
        assert.match(liveSrc, /mediaStageRef\.current\.innerHTML = ""/);

        const spaceSrc = fs.readFileSync(path.join(webRoot, "src/app/spaces/[id]/page.tsx"), "utf8");
        assert.match(spaceSrc, /socket\.off\("space:ended",\s*onEnded\)/);

        const editSrc = fs.readFileSync(path.join(webRoot, "src/app/post/[id]/edit/page.tsx"), "utf8");
        assert.match(editSrc, /postType === "article" && !title\.trim\(\)/);

        const navSrc = fs.readFileSync(path.join(webRoot, "src/app/components/LayoutWrapper.tsx"), "utf8");
        for (const href of ["/communities", "/orgs", "/jobs", "/marketplace", "/live", "/spaces"]) {
            assert.ok(navSrc.includes(`href="${href}"`), `MobileNav missing ${href}`);
        }
    });

    it("Web landing reload avoids blocking guest spinner and /auth/me waterfall (#192)", () => {
        const apiSrc = fs.readFileSync(path.join(webRoot, "src/lib/api.ts"), "utf8");
        assert.match(apiSrc, /127\.0\.0\.1:5000\/api\/v1/);
        assert.match(apiSrc, /consumeLastRefreshedUser/);

        const socketSrc = fs.readFileSync(path.join(webRoot, "src/context/SocketContext.tsx"), "utf8");
        assert.match(socketSrc, /127\.0\.0\.1:5000/);

        const authSrc = fs.readFileSync(path.join(webRoot, "src/context/AuthContext.tsx"), "utf8");
        assert.match(authSrc, /useState\(false\)/);
        assert.match(authSrc, /zuvo_has_session/);
        assert.match(authSrc, /consumeLastRefreshedUser\(\)/);
    });
});
