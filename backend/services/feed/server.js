const express = require("express");
const compression = require("compression");
const dotenv = require("dotenv");
const { logger, requestTrace, connectRedis, redisClient, connectDB, initTracing, metrics, faultInjection, errorHandler, authenticate, authorize, internalServices, attachAuthorProfiles, attachPostViewerState, richPosts, models, HealthCheck, audit, communityVisibility } = require("@zuvo/shared");
const startService = require("./src/startup");
const { filterVisibleFeedItems } = require("./src/filterFeedItems");
const { buildRankCandidates, applyRankedOrder } = require("./src/utils/rankFeed");

dotenv.config();
process.env.SERVICE_NAME = "feed-service";

initTracing(process.env.SERVICE_NAME);

const Post = models.Post();
const HiddenPost = models.HiddenPost();
const Relationship = models.Relationship();
const Community = models.Community();
const CommunityMember = models.CommunityMember();

const app = express();

app.use(requestTrace);
app.use(metrics.metricsMiddleware(process.env.SERVICE_NAME));
app.use(faultInjection);
app.use(compression());
app.use(express.json());

/**
 * @openapi
 * /api/v1/feed:
 *   get:
 *     tags: [Feed]
 *     summary: Get the personalized feed for the authenticated user
 *     description: Served from the pre-computed Redis feed when available, otherwise falls back to posts from followed users.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *     responses:
 *       200:
 *         description: Paginated feed items
 *       401:
 *         description: Unauthorized
 * @desc    Get personalized feed for a user
 * @route   GET /api/v1/feed
 * @access  Private
 */
app.get("/api/v1/feed", authenticate, async (req, res, next) => {
    try {
        const userId = req.user.id || req.user._id;
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const skip = (page - 1) * limit;

        // Try pre-computed Redis feed first
        const feedKey = `user:${userId}:feed`;
        const fetchEnd = Math.max(50, skip + limit - 1);
        const cachedFeed = await redisClient.lRange(feedKey, 0, fetchEnd);

        if (cachedFeed && cachedFeed.length > 0) {
            const rawItems = cachedFeed
                .map(item => {
                    try { return JSON.parse(item); } catch { return null; }
                })
                .filter(Boolean);
            const items = await filterVisibleFeedItems({
                items: rawItems,
                userId,
                Post,
                HiddenPost,
                Relationship,
                Community,
                CommunityMember
            });
            const paginated = await attachPostViewerState(items.slice(skip, skip + limit), userId);
            return res.status(200).json({
                success: true,
                count: paginated.length,
                total: items.length,
                page,
                limit,
                pages: Math.ceil(items.length / limit),
                data: paginated
            });
        }

        // Fallback to DB: fetch posts from followed users
        // Get users the current user follows
        let followingIds = [];
        try {
            const followingRes = await internalServices.getFollowing(userId);
            if (followingRes && Array.isArray(followingRes)) {
                followingIds = followingRes.map(f => (f.id || f._id).toString());
            }
        } catch (err) {
            logger.warn(`Failed to fetch following list: ${err.message}`);
        }

        // Always include own posts
        followingIds.push(userId.toString());

        // Get hidden posts for filtering
        const hiddenRecords = await HiddenPost.find({ user: userId }).select("post").lean();
        const hiddenPostIds = hiddenRecords.map(h => h.post.toString());

        const blockedRows = await Relationship.find({
            $or: [
                { follower: userId, $or: [{ status: { $in: ["blocked", "muted"] } }, { muted: true }] },
                { following: userId, status: "blocked" }
            ]
        }).select("follower following").lean();
        const blockedUserIds = new Set(
            blockedRows.map(r => (r.follower.toString() === userId.toString() ? r.following : r.follower).toString())
        );
        const filteredFollowing = followingIds.filter(id => !blockedUserIds.has(id.toString()));

        const hiddenCommunityIds = await communityVisibility.getHiddenPrivateCommunityIds(userId, {
            isAdmin: req.user?.role === "admin",
        });

        // Fetch posts with filtering
        const filter = {
            author: { $in: filteredFollowing },
            status: "published",
            isDeleted: { $ne: true },
            moderationStatus: { $ne: "flagged_hidden" }
        };
        if (hiddenCommunityIds.length > 0) {
            filter.communityId = { $nin: hiddenCommunityIds };
        }
        if (hiddenPostIds.length > 0) {
            filter._id = { $nin: hiddenPostIds };
        }

        const total = await Post.countDocuments(filter);

        const posts = await Post.find(filter)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .select('title slug author tags content media createdAt likesCount commentsCount repostsCount status postType poll threadRootId threadParentId threadOrder repostOfPostId quotedPostId')
            .lean();

        // One batched author lookup instead of one HTTP call per post
        const postsWithAuthors = await attachAuthorProfiles(posts, internalServices);
        const postsWithViewer = await attachPostViewerState(postsWithAuthors, userId);
        const enrichedPosts = await richPosts.attachRichPostMetadata(postsWithViewer, userId);

        res.status(200).json({
            success: true,
            count: posts.length,
            total,
            page,
            pages: Math.ceil(total / limit),
            data: enrichedPosts
        });
    } catch (err) {
        next(err);
    }
});

const DEFAULT_FEED_CONFIG = {
    weights: { interest: 2.5, affinity: 2.0, dwell: 1.5, engagement: 1.2, freshness: 3.0 },
    pinnedPostIds: [],
    suppressedTags: []
};

app.get("/api/v1/feed/admin/config", authenticate, authorize("admin"), async (req, res, next) => {
    try {
        let config = DEFAULT_FEED_CONFIG;
        if (redisClient?.isOpen) {
            const raw = await redisClient.get("feed:admin:config");
            if (raw) {
                try {
                    const parsed = JSON.parse(raw);
                    config = {
                        weights: { ...DEFAULT_FEED_CONFIG.weights, ...(parsed.weights || {}) },
                        pinnedPostIds: Array.isArray(parsed.pinnedPostIds) ? parsed.pinnedPostIds : [],
                        suppressedTags: Array.isArray(parsed.suppressedTags) ? parsed.suppressedTags : []
                    };
                } catch {
                    config = DEFAULT_FEED_CONFIG;
                }
            }
        }
        res.status(200).json({ success: true, data: config });
    } catch (err) {
        next(err);
    }
});

const safeWeight = (val, fallback) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(Math.max(n, 0), 20) : fallback;
};

app.put("/api/v1/feed/admin/config", authenticate, authorize("admin"), async (req, res, next) => {
    try {
        const { weights = {}, pinnedPostIds = [], suppressedTags = [] } = req.body || {};
        const nextConfig = {
            weights: {
                interest: safeWeight(weights.interest, DEFAULT_FEED_CONFIG.weights.interest),
                affinity: safeWeight(weights.affinity, DEFAULT_FEED_CONFIG.weights.affinity),
                dwell: safeWeight(weights.dwell, DEFAULT_FEED_CONFIG.weights.dwell),
                engagement: safeWeight(weights.engagement, DEFAULT_FEED_CONFIG.weights.engagement),
                freshness: safeWeight(weights.freshness, DEFAULT_FEED_CONFIG.weights.freshness)
            },
            pinnedPostIds: Array.isArray(pinnedPostIds) ? pinnedPostIds.map(String).slice(0, 20) : [],
            suppressedTags: Array.isArray(suppressedTags) ? suppressedTags.map(t => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 50) : []
        };
        if (redisClient?.isOpen) {
            await redisClient.set("feed:admin:config", JSON.stringify(nextConfig));
        }
        await audit.logAudit({
            userId: req.user._id || req.user.id,
            action: "ADMIN_FEED_CONFIG_UPDATE",
            resource: "FeedConfig",
            newData: nextConfig,
            ip: req.ip,
            userAgent: req.get("user-agent"),
            requestId: req.requestId
        });
        res.status(200).json({ success: true, data: nextConfig });
    } catch (err) {
        next(err);
    }
});
app.get("/api/v1/feed/for-you", authenticate, async (req, res, next) => {
    try {
        const userId = req.user._id || req.user.id;
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 10, 1), 50);
        const skip = (page - 1) * limit;

        let followingIds = [];
        try {
            const followingRes = await internalServices.getFollowing(userId);
            if (Array.isArray(followingRes)) {
                followingIds = followingRes.map(f => (f.id || f._id).toString());
            }
        } catch {
            // proceed with discovery candidates
        }

        let userInterests = [];
        let feedConfig = {
            weights: { interest: 2.5, affinity: 2.0, dwell: 1.5, engagement: 1.2, freshness: 3.0 },
            pinnedPostIds: [],
            suppressedTags: []
        };
        if (redisClient?.isOpen) {
            userInterests = await redisClient.zRange(`user:interests:${userId}`, 0, 9, { REV: true }).catch(() => []);
            const rawCfg = await redisClient.get("feed:admin:config").catch(() => null);
            if (rawCfg) {
                try {
                    const parsed = JSON.parse(rawCfg);
                    feedConfig = {
                        weights: { ...feedConfig.weights, ...(parsed.weights || {}) },
                        pinnedPostIds: Array.isArray(parsed.pinnedPostIds) ? parsed.pinnedPostIds.map(String) : [],
                        suppressedTags: Array.isArray(parsed.suppressedTags) ? parsed.suppressedTags.map(t => String(t).toLowerCase()) : []
                    };
                } catch {
                    // use defaults
                }
            }
        }

        const [hiddenRecords, blockedRows] = await Promise.all([
            HiddenPost.find({ user: userId }).select("post").lean(),
            Relationship.find({
                $or: [
                    { follower: userId, $or: [{ status: { $in: ["blocked", "muted"] } }, { muted: true }] },
                    { following: userId, status: "blocked" }
                ]
            }).select("follower following").lean()
        ]);
        const hiddenPostIds = hiddenRecords.map(h => h.post.toString());
        const blockedAuthors = blockedRows.map(r => (r.follower.toString() === userId.toString() ? r.following : r.follower));

        const filter = {
            status: "published",
            isDeleted: { $ne: true },
            moderationStatus: { $ne: "flagged_hidden" }
        };
        if (hiddenPostIds.length > 0) {
            filter._id = { $nin: hiddenPostIds };
        }
        if (blockedAuthors.length > 0) {
            filter.author = { $nin: blockedAuthors };
        }
        if (feedConfig.suppressedTags.length > 0) {
            filter.tags = { $nin: feedConfig.suppressedTags };
        }

        const candidatesRaw = await Post.find(filter)
            .sort({ createdAt: -1, likesCount: -1 })
            .limit(60)
            .select("title slug author tags content media createdAt likesCount commentsCount repostsCount status postType poll threadRootId threadParentId threadOrder repostOfPostId quotedPostId")
            .lean();

        const dwellByPost = {};
        if (redisClient?.isOpen && candidatesRaw.length > 0) {
            await Promise.all(
                candidatesRaw.map(async (p) => {
                    const vals = await redisClient.hGetAll(`post:dwell:${p._id}`).catch(() => null);
                    if (vals?.totalMs) dwellByPost[p._id.toString()] = Number(vals.totalMs) || 0;
                })
            );
        }

        const candidates = buildRankCandidates(candidatesRaw, followingIds, dwellByPost);
        const rankedScores = await internalServices.callAiMl(
            "/internal/ml/rank",
            { userInterests, candidates, weights: feedConfig.weights },
            null,
            req.requestId
        );

        let ordered = applyRankedOrder(candidatesRaw, rankedScores);
        if (feedConfig.pinnedPostIds.length > 0) {
            const pinnedSet = new Set(feedConfig.pinnedPostIds);
            const pinned = ordered.filter(p => pinnedSet.has((p._id || p.id).toString()));
            const rest = ordered.filter(p => !pinnedSet.has((p._id || p.id).toString()));
            ordered = [...pinned, ...rest];
        }
        const paged = ordered.slice(skip, skip + limit);
        const postsWithAuthors = await attachAuthorProfiles(paged, internalServices);
        const postsWithViewer = await attachPostViewerState(postsWithAuthors, userId);

        res.status(200).json({
            success: true,
            count: postsWithViewer.length,
            total: ordered.length,
            page,
            limit,
            pages: Math.ceil(ordered.length / limit),
            data: postsWithViewer
        });
    } catch (err) {
        next(err);
    }
});

metrics.mountMetrics(app);
app.get("/health", async (req, res) => {
    res.status(200).json(await HealthCheck.getHealth());
});

app.get("/ready", async (req, res) => {
    const ready = await HealthCheck.getReady();
    res.status(ready.status === "UP" ? 200 : 503).json(ready);
});

// Global Error Handler
app.use(errorHandler);

const PORT = process.env.PORT || 8005;
startService({
    connectDB,
    connectRedis,
    listen: () => app.listen(PORT, () => {
        logger.info(`Feed service running on port ${PORT}`);
    })
}).catch(err => {
    logger.error("Feed Service Startup Failed", err);
    process.exit(1);
});
