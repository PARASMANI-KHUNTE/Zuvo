const express = require("express");
const compression = require("compression");
const dotenv = require("dotenv");
const { logger, requestTrace, connectRedis, redisClient, connectDB, initTracing, metrics, faultInjection, errorHandler, authenticate, internalServices, attachAuthorProfiles, models, HealthCheck } = require("@zuvo/shared");
const startService = require("./src/startup");
const { filterVisibleFeedItems } = require("./src/filterFeedItems");
const { buildRankCandidates, applyRankedOrder } = require("./src/utils/rankFeed");

dotenv.config();
process.env.SERVICE_NAME = "feed-service";

initTracing(process.env.SERVICE_NAME);

const Post = models.Post();
const HiddenPost = models.HiddenPost();
const Relationship = models.Relationship();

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
                HiddenPost
            });
            const paginated = items.slice(skip, skip + limit);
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
                { follower: userId, status: { $in: ["blocked", "muted"] } },
                { following: userId, status: "blocked" }
            ]
        }).select("follower following").lean();
        const blockedUserIds = new Set(
            blockedRows.map(r => (r.follower.toString() === userId.toString() ? r.following : r.follower).toString())
        );
        const filteredFollowing = followingIds.filter(id => !blockedUserIds.has(id.toString()));

        // Fetch posts with filtering
        const filter = {
            author: { $in: filteredFollowing },
            status: "published",
            isDeleted: { $ne: true },
            moderationStatus: { $ne: "flagged_hidden" }
        };
        if (hiddenPostIds.length > 0) {
            filter._id = { $nin: hiddenPostIds };
        }

        const total = await Post.countDocuments(filter);

        const posts = await Post.find(filter)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .select('title slug author tags content media createdAt likesCount commentsCount status')
            .lean();

        // One batched author lookup instead of one HTTP call per post
        const postsWithAuthors = await attachAuthorProfiles(posts, internalServices);

        res.status(200).json({
            success: true,
            count: posts.length,
            total,
            page,
            pages: Math.ceil(total / limit),
            data: postsWithAuthors
        });
    } catch (err) {
        next(err);
    }
});

// Health Checks
app.get("/api/v1/feed/for-you", authenticate, async (req, res, next) => {
    try {
        const userId = req.user._id || req.user.id;
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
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
        if (redisClient?.isOpen) {
            userInterests = await redisClient.zRange(`user:interests:${userId}`, 0, 9, { REV: true }).catch(() => []);
        }

        const hiddenRecords = await HiddenPost.find({ user: userId }).select("post").lean();
        const hiddenPostIds = hiddenRecords.map(h => h.post.toString());

        const filter = {
            status: "published",
            isDeleted: { $ne: true },
            moderationStatus: { $ne: "flagged_hidden" }
        };
        if (hiddenPostIds.length > 0) {
            filter._id = { $nin: hiddenPostIds };
        }

        const candidatesRaw = await Post.find(filter)
            .sort({ createdAt: -1, likesCount: -1 })
            .limit(60)
            .select("title slug author tags content media createdAt likesCount commentsCount status")
            .lean();

        const candidates = buildRankCandidates(candidatesRaw, followingIds);
        const rankedScores = await internalServices.callAiMl(
            "/internal/ml/rank",
            { userInterests, candidates },
            null,
            req.requestId
        );

        const ordered = applyRankedOrder(candidatesRaw, rankedScores);
        const paged = ordered.slice(skip, skip + limit);
        const postsWithAuthors = await attachAuthorProfiles(paged, internalServices);

        res.status(200).json({
            success: true,
            count: postsWithAuthors.length,
            total: ordered.length,
            page,
            limit,
            pages: Math.ceil(ordered.length / limit),
            data: postsWithAuthors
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
