const registerAdminRoutes = (app, {
    authenticate,
    authorize,
    redisClient,
    MessageBus,
    models,
    audit,
    logger,
    STREAM_NAME,
    DLQ_STREAM,
    parseDlqEntries
}) => {
    app.get("/admin/dlq", authenticate, authorize("admin"), async (req, res) => {
        try {
            const requested = Number.parseInt(req.query.limit, 10);
            const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : 50, 1), 500);
            const entries = await redisClient.xRevRange(DLQ_STREAM, "+", "-", { COUNT: limit });
            const data = parseDlqEntries(entries);
            res.status(200).json({ success: true, dlqStream: DLQ_STREAM, count: data.length, data });
        } catch (err) {
            logger.error("Failed to read the dead-letter stream", err);
            res.status(500).json({ success: false, message: "Failed to read the dead-letter stream" });
        }
    });

    app.post("/admin/dlq/replay", authenticate, authorize("admin"), async (req, res) => {
        try {
            const { entryId } = req.body || {};
            if (!entryId) {
                return res.status(400).json({ success: false, message: "entryId is required" });
            }
            const entries = await redisClient.xRange(DLQ_STREAM, entryId, entryId, { COUNT: 1 });
            if (!entries || entries.length === 0) {
                return res.status(404).json({ success: false, message: "DLQ entry not found" });
            }
            const parsed = parseDlqEntries(entries)[0];
            const payload = parsed?.task && typeof parsed.task === "object"
                ? { ...parsed.task, retries: 0 }
                : null;
            if (!payload || !payload.type) {
                return res.status(400).json({ success: false, message: "DLQ entry cannot be replayed" });
            }
            await MessageBus.publish(STREAM_NAME, payload);
            await redisClient.xDel(DLQ_STREAM, entryId);
            await audit.logAudit({
                userId: req.user._id || req.user.id,
                action: "DLQ_REPLAY",
                resource: "DLQ",
                newData: { entryId, taskType: payload.type },
                ip: req.ip,
                userAgent: req.get("user-agent"),
                requestId: req.requestId
            });
            res.status(200).json({ success: true, message: "DLQ entry replayed", entryId });
        } catch (err) {
            logger.error("Failed to replay DLQ entry", err);
            res.status(500).json({ success: false, message: "Failed to replay DLQ entry" });
        }
    });

    app.delete("/admin/dlq/purge", authenticate, authorize("admin"), async (req, res) => {
        try {
            const removed = await redisClient.del(DLQ_STREAM);
            await audit.logAudit({
                userId: req.user._id || req.user.id,
                action: "DLQ_PURGE",
                resource: "DLQ",
                newData: { removed },
                ip: req.ip,
                userAgent: req.get("user-agent"),
                requestId: req.requestId
            });
            res.status(200).json({ success: true, message: "Dead-letter stream purged", removed });
        } catch (err) {
            logger.error("Failed to purge dead-letter stream", err);
            res.status(500).json({ success: false, message: "Failed to purge dead-letter stream" });
        }
    });

    app.get("/admin/analytics", authenticate, authorize("admin"), async (req, res) => {
        try {
            const User = models.User();
            const Post = models.Post();
            const Report = models.Report();

            const [totalUsers, activeUsers, suspendedUsers, totalPosts, flaggedPosts, pendingReports] = await Promise.all([
                User.countDocuments({}),
                User.countDocuments({ accountStatus: "active" }),
                User.countDocuments({ accountStatus: "deactivated" }),
                Post.countDocuments({ isDeleted: { $ne: true } }),
                Post.countDocuments({ moderationStatus: { $in: ["needs_review", "flagged_hidden"] }, isDeleted: { $ne: true } }),
                Report.countDocuments({ status: "pending" })
            ]);

            const topTags = {};
            const dwellTotals = [];
            if (redisClient?.isOpen) {
                let checkedInterests = 0;
                for await (const key of redisClient.scanIterator({ MATCH: "user:interests:*", COUNT: 50 })) {
                    const tags = await redisClient.zRangeWithScores(key, 0, 9, { REV: true }).catch(() => []);
                    for (const { value, score } of tags) {
                        topTags[value] = (topTags[value] || 0) + Number(score || 0);
                    }
                    checkedInterests += 1;
                    if (checkedInterests >= 50) break;
                }
                let checkedDwell = 0;
                for await (const key of redisClient.scanIterator({ MATCH: "post:dwell:*", COUNT: 50 })) {
                    const vals = await redisClient.hGetAll(key).catch(() => null);
                    const totalMs = Number(vals?.totalMs) || 0;
                    if (totalMs > 0) {
                        dwellTotals.push({ postId: key.replace("post:dwell:", ""), dwellMs: totalMs, views: Number(vals?.views) || 0 });
                    }
                    checkedDwell += 1;
                    if (checkedDwell >= 30) break;
                }
            }

            const trendingInterests = Object.entries(topTags)
                .map(([tag, score]) => ({ tag, score: Math.round(score * 100) / 100 }))
                .sort((a, b) => b.score - a.score)
                .slice(0, 15);
            dwellTotals.sort((a, b) => b.dwellMs - a.dwellMs);

            res.status(200).json({
                success: true,
                data: {
                    users: { total: totalUsers, active: activeUsers, suspended: suspendedUsers },
                    posts: { total: totalPosts, flagged: flaggedPosts },
                    reports: { pending: pendingReports },
                    trendingInterests,
                    topDwellPosts: dwellTotals.slice(0, 10)
                }
            });
        } catch (err) {
            logger.error("Failed to gather admin analytics", err);
            res.status(500).json({ success: false, message: "Failed to gather analytics" });
        }
    });

    app.get("/admin/audit-logs", authenticate, authorize("admin"), async (req, res) => {
        try {
            const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
            const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 30, 1), 100);
            const skip = (page - 1) * limit;
            const filter = {};
            if (req.query.action) filter.action = String(req.query.action);
            if (req.query.resource) filter.resource = String(req.query.resource);

            const [logs, total] = await Promise.all([
                audit.AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
                audit.AuditLog.countDocuments(filter)
            ]);

            res.status(200).json({
                success: true,
                count: logs.length,
                total,
                page,
                pages: Math.ceil(total / limit),
                data: logs
            });
        } catch (err) {
            logger.error("Failed to fetch audit logs", err);
            res.status(500).json({ success: false, message: "Failed to fetch audit logs" });
        }
    });
};

module.exports = { registerAdminRoutes };
