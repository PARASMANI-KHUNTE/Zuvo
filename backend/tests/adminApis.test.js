const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("Issue #82: admin routes are wired with authenticate + authorize('admin')", () => {
    const authRoutes = fs.readFileSync(
        path.join(__dirname, "../services/auth/src/routes/auth.js"),
        "utf8"
    );
    assert.match(authRoutes, /router\.get\("\/admin\/users",\s*authenticate,\s*authorize\("admin"\)/);
    assert.match(authRoutes, /router\.patch\("\/admin\/users\/:id\/status",\s*authenticate,\s*authorize\("admin"\)/);
    assert.match(authRoutes, /router\.patch\("\/admin\/users\/:id\/role",\s*authenticate,\s*authorize\("admin"\)/);

    const interactionsRoutes = fs.readFileSync(
        path.join(__dirname, "../services/interactions/src/routes/interactions.js"),
        "utf8"
    );
    assert.match(interactionsRoutes, /router\.get\("\/admin\/reports",\s*authenticate,\s*authorize\("admin"\)/);
    assert.match(interactionsRoutes, /router\.patch\("\/admin\/reports\/:id",\s*authenticate,\s*authorize\("admin"\)/);

    const workerAdminRoutes = fs.readFileSync(
        path.join(__dirname, "../services/worker/src/adminRoutes.js"),
        "utf8"
    );
    assert.match(workerAdminRoutes, /app\.post\("\/admin\/dlq\/replay",\s*authenticate,\s*authorize\("admin"\)/);
    assert.match(workerAdminRoutes, /app\.delete\("\/admin\/dlq\/purge",\s*authenticate,\s*authorize\("admin"\)/);
    assert.match(workerAdminRoutes, /app\.get\("\/admin\/analytics",\s*authenticate,\s*authorize\("admin"\)/);
    assert.match(workerAdminRoutes, /app\.get\("\/admin\/audit-logs",\s*authenticate,\s*authorize\("admin"\)/);

    const feedServer = fs.readFileSync(
        path.join(__dirname, "../services/feed/server.js"),
        "utf8"
    );
    assert.match(feedServer, /app\.get\("\/api\/v1\/feed\/admin\/config",\s*authenticate,\s*authorize\("admin"\)/);
    assert.match(feedServer, /app\.put\("\/api\/v1\/feed\/admin\/config",\s*authenticate,\s*authorize\("admin"\)/);
});

test("Issue #82: blog moderation queue supports pagination and ai-ml rank supports weights", () => {
    const blogCtrl = fs.readFileSync(
        path.join(__dirname, "../services/blog/src/controllers/blog.js"),
        "utf8"
    );
    assert.match(blogCtrl, /getModerationQueue[\s\S]*total[\s\S]*pages/);

    const aiMl = fs.readFileSync(
        path.join(__dirname, "../services/ai-ml/app/main.py"),
        "utf8"
    );
    assert.match(aiMl, /weights:\s*Optional\[dict\[str,\s*float\]\]\s*=\s*None/);
});
