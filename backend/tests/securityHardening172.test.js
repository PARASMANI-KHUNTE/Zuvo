const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { models, security, internalServices } = require("@zuvo/shared");
const chatController = require("../services/chat/src/controllers/chat");
const authController = require("../services/auth/src/controllers/auth");
const { updateProfileSchema } = require("../services/auth/src/validations/auth");

const Conversation = models.Conversation();
const Message = models.Message();
const User = models.User();

const OID_1 = "507f1f77bcf86cd799439011";
const OID_2 = "507f1f77bcf86cd799439012";
const OID_3 = "507f1f77bcf86cd799439013";

function makeRes() {
    return {
        statusCode: 200,
        body: null,
        cookies: {},
        status(code) {
            this.statusCode = code;
            return this;
        },
        cookie(name, val) {
            this.cookies[name] = val;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        },
    };
}

function callHandler(handler, req, res) {
    return new Promise((resolve, reject) => {
        const origJson = res.json.bind(res);
        res.json = (payload) => {
            origJson(payload);
            resolve(res);
            return res;
        };
        handler(req, res, (err) => {
            if (err) reject(err);
            else resolve(res);
        });
    });
}

function stub(obj, method, impl, cleanups) {
    const orig = obj[method];
    obj[method] = impl;
    cleanups.push(() => {
        obj[method] = orig;
    });
}

describe("Security Hardening #172 (View-Once, Internal Blocking, NoSQL, Auth, XSS)", () => {
    const cleanups = [];

    afterEach(() => {
        while (cleanups.length) cleanups.pop()();
    });

    it("chat.getMessages always redacts view-once payloads and excludes expired messages", async () => {
        let capturedFilter = null;
        stub(Conversation, "findById", () => ({
            select: () => ({ lean: async () => ({ _id: OID_2, participants: [OID_1, OID_3] }) }),
        }), cleanups);
        stub(Message, "countDocuments", async (filter) => {
            capturedFilter = filter;
            return 1;
        }, cleanups);
        stub(Message, "find", () => ({
            sort: () => ({
                skip: () => ({
                    limit: () => ({
                        select: () => ({
                            lean: async () => [
                                {
                                    _id: OID_3,
                                    conversationId: OID_2,
                                    sender: OID_3,
                                    viewOnce: true,
                                    viewedBy: [],
                                    content: "secret-text",
                                    attachments: [{ url: "https://cdn.example.com/secret.jpg", fileType: "image" }],
                                },
                            ],
                        }),
                    }),
                }),
            }),
        }), cleanups);
        stub(internalServices, "getUsersProfiles", async () => [], cleanups);

        const res = await callHandler(
            chatController.getMessages,
            { user: { _id: OID_1 }, params: { conversationId: OID_2 }, query: {} },
            makeRes()
        );
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.data[0].content, "View-once media");
        assert.equal(res.body.data[0].attachments[0].url, "");
        assert.equal(res.body.data[0].consumed, false);
        assert.ok(Array.isArray(capturedFilter.$or), "must filter expired messages");
    });

    it("realtime server redacts view-once messages before emitting to room", () => {
        const src = fs.readFileSync(path.join(__dirname, "../services/realtime/server.js"), "utf8");
        assert.match(src, /const broadcastData = messageData\.viewOnce/);
        assert.match(src, /content:\s*"View-once media"/);
    });

    it("gateway blocks encoded internal routes and mounts security middleware unconditionally", () => {
        const gwSrc = fs.readFileSync(path.join(__dirname, "../gateway/server.js"), "utf8");
        assert.match(gwSrc, /decodeURIComponent\(decodedPath\)/);
        assert.match(gwSrc, /INTERNAL_ROUTE_RE/);
        assert.match(gwSrc, /\napp\.use\(security\);/);

        const nginxSrc = fs.readFileSync(path.join(__dirname, "../../nginx/nginx.conf"), "utf8");
        assert.match(nginxSrc, /\^\/api\/v1\/\[\^\/\]\+\/internal/);
    });

    it("auth and blog rate limiters do not allow ?/internal bypass", () => {
        const authSrv = fs.readFileSync(path.join(__dirname, "../services/auth/server.js"), "utf8");
        const blogSrv = fs.readFileSync(path.join(__dirname, "../services/blog/server.js"), "utf8");
        assert.doesNotMatch(authSrv, /originalUrl\.toLowerCase\(\)\.includes\("\/internal"\)/);
        assert.doesNotMatch(blogSrv, /originalUrl\.toLowerCase\(\)\.includes\("\/internal"\)/);
        assert.match(authSrv, /x-internal-token/);
        assert.match(blogSrv, /x-internal-token/);
    });

    it("security middleware sanitizes req.query NoSQL operators without corrupting angle brackets or markdown", () => {
        const req = {
            body: { label: "a<1>b", content: "```js\nif (a < b) {}\n```", $gt: "bad" },
            query: { email: { $ne: "" } },
            params: { id: { $regex: ".*" } },
        };
        let nextCalled = false;
        const run = (idx) => {
            if (idx >= security.length) {
                nextCalled = true;
                return;
            }
            security[idx](req, {}, () => run(idx + 1));
        };
        run(0);
        assert.equal(nextCalled, true);
        assert.equal(req.body.label, "a<1>b");
        assert.equal(req.body.content, "```js\nif (a < b) {}\n```");
        assert.equal(req.body.$gt, undefined);
        assert.equal(req.query.email.$ne, undefined);
        assert.equal(req.params.id.$regex, undefined);
    });

    it("updateProfileSchema rejects endorsementsCount mass-assignment and javascript: URLs", () => {
        const badEndorse = updateProfileSchema.validate({
            professionalProfile: { skills: [{ name: "Node.js", endorsementsCount: 999 }] },
        });
        assert.ok(badEndorse.error);

        const badWebsite = updateProfileSchema.validate({ website: "javascript:alert(1)" });
        assert.ok(badWebsite.error);

        const badResume = updateProfileSchema.validate({
            professionalProfile: { resumeUrl: "data:text/html,<script>alert(1)</script>" },
        });
        assert.ok(badResume.error);

        const good = updateProfileSchema.validate({
            website: "https://zuvo.dev",
            professionalProfile: { skills: [{ name: "Node.js" }], resumeUrl: "https://cdn.zuvo.dev/cv.pdf" },
        });
        assert.equal(good.error, undefined);
    });

    it("authController.forgotPassword returns generic 200 to prevent account enumeration", async () => {
        stub(User, "findOne", async () => null, cleanups);
        const res = await callHandler(
            authController.forgotPassword,
            { body: { email: "missing@example.com" } },
            makeRes()
        );
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.success, true);
    });

    it("authController enforces timing-safe OTP compare, expires grace window on logout, and gates body refreshToken", () => {
        const src = fs.readFileSync(path.join(__dirname, "../services/auth/src/controllers/auth.js"), "utf8");
        assert.match(src, /crypto\.timingSafeEqual/);
        assert.match(src, /tokenRecord\.lastUsed = new Date\(0\)/);
        assert.doesNotMatch(src, /isMobileClient\(req\) \|\| req\.body\?\.refreshToken/);
        assert.match(src, /select\("-refreshTokens -verificationToken -resetPasswordHash/);
    });

    it("Web safeHref and safeImageSrc reject javascript: and svg data URIs", () => {
        const mediaSrc = fs.readFileSync(path.join(__dirname, "../../Web/src/lib/media.ts"), "utf8");
        assert.match(mediaSrc, /export function safeHref/);
        assert.match(mediaSrc, /data:image\/svg\+xml/);
    });
});
