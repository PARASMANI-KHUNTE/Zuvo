const express = require("express");
const compression = require("compression");
const dotenv = require("dotenv");
const { models, logger, requestTrace, connectRedis, redisClient, connectDB, initTracing, metrics, faultInjection, errorHandler, authenticate, optionalAuth, internalServices, HealthCheck, rateLimiter } = require("@zuvo/shared");
const { mergeHybridResults } = require("./src/utils/hybridSearch");
const { escapeRegex } = require("../../shared/utils/regex");
const Post = models.Post();

dotenv.config();
process.env.SERVICE_NAME = "search-service";

initTracing(process.env.SERVICE_NAME);

const mongoose = require("mongoose");

const app = express();

// Search results are cached in Redis under a versioned key. The background
// worker bumps SEARCH_CACHE_VERSION_KEY (SEARCH_INDEX task) whenever a post is
// created, which invalidates every cached query at once.
const SEARCH_CACHE_VERSION_KEY = "search:cache:version";
const SEARCH_CACHE_TTL = 120;

const buildSearchCacheKey = (version, parts) => {
    const digest = require("crypto").createHash("sha1").update(parts.join("|")).digest("hex");
    return `search:cache:${version}:${digest}`;
};

app.use(requestTrace);
app.use(metrics.metricsMiddleware(process.env.SERVICE_NAME));
app.use(faultInjection);
app.use(compression());
app.use(express.json());

/**
 * @openapi
 * /api/v1/search:
 *   get:
 *     tags: [Search]
 *     summary: Search posts and users
 *     parameters:
 *       - in: query
 *         name: q
 *         required: true
 *         schema:
 *           type: string
 *           minLength: 2
 *         description: Search query
 *       - in: query
 *         name: type
 *         schema:
 *           type: string
 *           enum: [all, posts, users]
 *           default: all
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
 *         description: Search results
 *       400:
 *         description: Query shorter than 2 characters
 * @desc    Search posts and users
 * @route   GET /api/v1/search?q=query&type=posts|users|all&page=1&limit=10
 * @access  Public
 */
app.get("/api/v1/search", rateLimiter(3600, 500), async (req, res, next) => {
    try {
        const { q, type = "all", page = 1, limit = 10 } = req.query;

        if (!q || q.trim().length < 2) {
            return res.status(400).json({ success: false, message: "Search query must be at least 2 characters" });
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);
        const searchRegex = new RegExp(escapeRegex(q.trim()), "i");

        logger.info(`Search query: "${q}" | type: ${type}`);

        // Serve from the versioned cache when possible
        let cacheKey = null;
        try {
            const version = (await redisClient.get(SEARCH_CACHE_VERSION_KEY)) || "0";
            cacheKey = buildSearchCacheKey(version, [q.trim().toLowerCase(), type, page, limit]);
            const cached = cacheKey ? await redisClient.get(cacheKey) : null;
            if (cached) {
                logger.info(`Search cache hit for "${q}"`);
                return res.status(200).json(JSON.parse(cached));
            }
        } catch (cacheErr) {
            logger.warn(`Search cache unavailable, falling through to DB: ${cacheErr.message}`);
            cacheKey = null;
        }

        let results = { posts: [], users: [] };
        let postAuthorIds = new Set();

        if (type === "posts" || type === "all") {
            const parsedLimit = parseInt(limit);
            const [posts, semanticHits] = await Promise.all([
                Post.find({
                    isDeleted: { $ne: true },
                    status: "published",
                    moderationStatus: { $ne: "flagged_hidden" },
                    $or: [
                        { title: searchRegex },
                        { content: searchRegex },
                        { tags: { $in: [searchRegex] } }
                    ]
                })
                    .select("title content slug tags author media image likesCount commentsCount createdAt")
                    .sort({ createdAt: -1 })
                    .skip(skip)
                    .limit(parsedLimit)
                    .lean(),
                internalServices.callAiMl(
                    "/internal/ai/search",
                    { query: q.trim(), limit: parsedLimit },
                    [],
                    req.requestId
                )
            ]);

            const regexIds = new Set(posts.map(p => p._id.toString()));
            const extraIds = (Array.isArray(semanticHits) ? semanticHits : [])
                .map(h => String(h.id || ""))
                .filter(id => id && !regexIds.has(id));

            let extraPosts = [];
            if (extraIds.length > 0) {
                extraPosts = await Post.find({
                    _id: { $in: extraIds },
                    isDeleted: { $ne: true },
                    status: "published",
                    moderationStatus: { $ne: "flagged_hidden" }
                })
                    .select("title content slug tags author media image likesCount commentsCount createdAt")
                    .lean()
                    .catch(() => []);
            }

            const allPosts = [...posts, ...extraPosts];
            const hydratedPosts = await Promise.all(allPosts.map(async (post) => {
                const postObj = { ...post };
                postObj.author = await internalServices.getUserProfile(post.author);
                if (postObj.author && postObj.author._id) {
                    postAuthorIds.add(postObj.author._id.toString());
                }
                return postObj;
            }));

            const extraMap = {};
            hydratedPosts.slice(posts.length).forEach(p => {
                extraMap[p._id.toString()] = p;
            });

            results.posts = mergeHybridResults(
                hydratedPosts.slice(0, posts.length),
                Array.isArray(semanticHits) ? semanticHits : [],
                extraMap,
                parsedLimit
            );
        }

        if (type === "users" || type === "all") {
            const users = await internalServices.searchUsers(q, limit, skip) || [];

            // Deduplicate matching users with post authors
            const userIds = new Set(users.map(u => (u.id || u._id).toString()));

            // Add authors of matched posts to the people list if not already there
            const additionalAuthors = [];
            for (const authorId of postAuthorIds) {
                if (!userIds.has(authorId)) {
                    try {
                        const authorProfile = await internalServices.getUserProfile(authorId);
                        if (authorProfile) additionalAuthors.push(authorProfile);
                    } catch (err) {
                        logger.error(`Failed to fetch author profile for search injection: ${err.message}`);
                    }
                }
            }

            results.users = [...additionalAuthors, ...users];
        }

        const payload = {
            success: true,
            query: q,
            page: parseInt(page),
            limit: parseInt(limit),
            data: results
        };

        if (cacheKey) {
            try {
                await redisClient.set(cacheKey, JSON.stringify(payload), { EX: SEARCH_CACHE_TTL });
            } catch (cacheErr) {
                logger.warn(`Failed to cache search results: ${cacheErr.message}`);
            }
        }

        res.status(200).json(payload);
    } catch (err) {
        next(err);
    }
});

app.get("/api/v1/search/related/:postId", rateLimiter(3600, 500), async (req, res, next) => {
    try {
        const { postId } = req.params;
        const limit = parseInt(req.query.limit) || 5;
        const target = await Post.findById(postId).select("title content tags").lean();
        if (!target) {
            return res.status(404).json({ success: false, message: "Post not found" });
        }

        const hits = await internalServices.callAiMl(
            "/internal/ai/related",
            { postId, title: target.title || "", content: target.content || "", limit },
            [],
            req.requestId
        );

        const hitIds = (Array.isArray(hits) ? hits : []).map(h => h.id).filter(Boolean);
        let related = [];
        if (hitIds.length > 0) {
            related = await Post.find({
                _id: { $in: hitIds },
                isDeleted: { $ne: true },
                status: "published",
                moderationStatus: { $ne: "flagged_hidden" }
            })
                .select("title slug tags author media likesCount commentsCount createdAt")
                .limit(limit)
                .lean();
        } else if (Array.isArray(target.tags) && target.tags.length > 0) {
            related = await Post.find({
                _id: { $ne: postId },
                tags: { $in: target.tags },
                isDeleted: { $ne: true },
                status: "published",
                moderationStatus: { $ne: "flagged_hidden" }
            })
                .select("title slug tags author media likesCount commentsCount createdAt")
                .sort({ createdAt: -1 })
                .limit(limit)
                .lean();
        }

        res.status(200).json({ success: true, data: related });
    } catch (err) {
        next(err);
    }
});

/**
 * @openapi
 * /api/v1/search/trending:
 *   get:
 *     tags: [Search]
 *     summary: Get trending topics/posts from the last 7 days
 *     responses:
 *       200:
 *         description: Trending topics
 * @desc    Get trending topics/posts
 * @route   GET /api/v1/search/trending
 * @access  Public
 */
app.get("/api/v1/search/trending", async (req, res, next) => {
    try {
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

        const trendingPosts = await Post.find({
            status: "published",
            isDeleted: { $ne: true },
            moderationStatus: { $ne: "flagged_hidden" },
            createdAt: { $gte: sevenDaysAgo }
        })
            .sort({ likesCount: -1, createdAt: -1 })
            .limit(5)
            .select('tags title likesCount commentsCount')
            .lean();

        // Map to simpler format for sidebars
        const trends = trendingPosts.map(p => ({
            id: p._id,
            tag: p.tags[0] || "General",
            title: p.title,
            postsCount: p.likesCount + p.commentsCount // Using sum as "engagement" score
        }));

        res.status(200).json({ success: true, data: trends });
    } catch (err) {
        next(err);
    }
});

/**
 * @openapi
 * /api/v1/search/suggested-users:
 *   get:
 *     tags: [Search]
 *     summary: Get suggested users to follow (excludes self and already followed)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Suggested users
 * @desc    Get suggested users to follow
 * @route   GET /api/v1/search/suggested-users
 * @access  Public
 */
app.get("/api/v1/search/suggested-users", optionalAuth, async (req, res, next) => {
    try {
        let exclude = [];
        if (req.user) {
            const userId = req.user.id || req.user._id;
            exclude.push(userId.toString());

            try {
                const followingRes = await internalServices.getFollowing(userId);
                if (followingRes && Array.isArray(followingRes)) {
                    const followedIds = followingRes.map(f => (f.id || f._id).toString());
                    exclude.push(...followedIds);
                }
            } catch (followErr) {
                logger.warn(`Failed to fetch followed users for exclusion: ${followErr.message}`);
                // Continue with just self-exclusion
            }
        }

        const users = await internalServices.searchUsers("", 5, 0, exclude);
        res.status(200).json({ success: true, data: users });
    } catch (err) {
        next(err);
    }
});

// Health Checks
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

const PORT = process.env.PORT || 8006;
app.listen(PORT, async () => {
    await connectDB();
    await connectRedis();
    logger.info(`Search service running on port ${PORT}`);
});
