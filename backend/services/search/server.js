const express = require("express");
const compression = require("compression");
const dotenv = require("dotenv");
const { models, logger, requestTrace, connectRedis, redisClient, connectDB, initTracing, metrics, faultInjection, errorHandler, authenticate, optionalAuth, internalServices, attachAuthorProfiles, attachPostViewerState, attachViewerFollowStatus, HealthCheck, rateLimiter, communityVisibility } = require("@zuvo/shared");
const { mergeHybridResults } = require("./src/utils/hybridSearch");
const { normalizeExplorePins, aggregateTrendingTags } = require("./src/utils/exploreDiscovery");
const { escapeRegex } = require("../../shared/utils/regex");
const Post = models.Post();
const Listing = models.Listing();
const Relationship = models.Relationship();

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
const SEARCH_RATE_LIMIT_MAX = Math.max(100, Number.parseInt(process.env.SEARCH_RATE_LIMIT_MAX || "1000", 10) || 1000);
const EXPLORE_RATE_LIMIT_MAX = Math.max(100, Number.parseInt(process.env.EXPLORE_RATE_LIMIT_MAX || "1200", 10) || 1200);

app.get("/api/v1/search", optionalAuth, rateLimiter(3600, SEARCH_RATE_LIMIT_MAX), async (req, res, next) => {
    try {
        const { q, type = "all", sort = "top", page = 1, limit = 10 } = req.query;
        const normalizedSort = String(sort).toLowerCase() === "latest" ? "latest" : "top";

        if (!q || q.trim().length < 2) {
            return res.status(400).json({ success: false, message: "Search query must be at least 2 characters" });
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);
        const searchRegex = new RegExp(escapeRegex(q.trim()), "i");

        logger.info(`Search query: "${q}" | type: ${type} | sort: ${normalizedSort}`);

        // Serve from the versioned cache when possible
        let cacheKey = null;
        try {
            const version = (await redisClient.get(SEARCH_CACHE_VERSION_KEY)) || "0";
            cacheKey = buildSearchCacheKey(version, [q.trim().toLowerCase(), type, normalizedSort, page, limit]);
            const cached = cacheKey ? await redisClient.get(cacheKey) : null;
            if (cached) {
                logger.info(`Search cache hit for "${q}"`);
                const parsed = JSON.parse(cached);
                const viewerId = (req.user?._id || req.user?.id || "").toString();
                if (viewerId && Array.isArray(parsed?.data?.posts)) {
                    parsed.data.posts = await attachPostViewerState(parsed.data.posts, viewerId);
                }
                if (viewerId && Array.isArray(parsed?.data?.users)) {
                    parsed.data.users = await attachViewerFollowStatus(parsed.data.users, viewerId);
                }
                return res.status(200).json(parsed);
            }
        } catch (cacheErr) {
            logger.warn(`Search cache unavailable, falling through to DB: ${cacheErr.message}`);
            cacheKey = null;
        }

        let results = { posts: [], users: [] };
        let postAuthorIds = new Set();

        const searchViewerId = (req.user?._id || req.user?.id || "").toString();
        const hiddenCommunityIds = await communityVisibility.getHiddenPrivateCommunityIds(searchViewerId, {
            isAdmin: req.user?.role === "admin",
        });
        const communityVisibilityFilter = hiddenCommunityIds.length > 0 ? { communityId: { $nin: hiddenCommunityIds } } : {};

        if (type === "posts" || type === "all") {
            const parsedLimit = parseInt(limit);
            const [posts, semanticHits] = await Promise.all([
                Post.find({
                    isDeleted: { $ne: true },
                    status: "published",
                    moderationStatus: { $ne: "flagged_hidden" },
                    ...communityVisibilityFilter,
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
                    moderationStatus: { $ne: "flagged_hidden" },
                    ...communityVisibilityFilter,
                })
                    .select("title content slug tags author media image likesCount commentsCount createdAt")
                    .lean()
                    .catch(() => []);
            }

            const allPosts = [...posts, ...extraPosts];
            const hydratedPosts = await attachAuthorProfiles(allPosts, internalServices);
            for (const postObj of hydratedPosts) {
                const authorId = postObj.author?._id || postObj.author?.id;
                if (authorId) {
                    postAuthorIds.add(authorId.toString());
                }
            }

            const extraMap = {};
            hydratedPosts.slice(posts.length).forEach(p => {
                extraMap[p._id.toString()] = p;
            });

            results.posts = normalizedSort === "latest"
                ? hydratedPosts
                    .slice(0, posts.length)
                    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
                : mergeHybridResults(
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
            const missingAuthorIds = [...postAuthorIds].filter(authorId => !userIds.has(authorId));
            let additionalAuthors = [];
            if (missingAuthorIds.length > 0) {
                try {
                    const fetched = await internalServices.getUsersProfiles(missingAuthorIds);
                    additionalAuthors = Array.isArray(fetched) ? fetched : Object.values(fetched || {});
                } catch (err) {
                    logger.error(`Failed to fetch author profiles for search injection: ${err.message}`);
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

        const viewerId = (req.user?._id || req.user?.id || "").toString();
        if (viewerId && ((Array.isArray(results.posts) && results.posts.length > 0) || (Array.isArray(results.users) && results.users.length > 0))) {
            const [hydratedPosts, hydratedUsers] = await Promise.all([
                Array.isArray(results.posts) && results.posts.length > 0
                    ? attachPostViewerState(results.posts, viewerId)
                    : Promise.resolve(results.posts),
                Array.isArray(results.users) && results.users.length > 0
                    ? attachViewerFollowStatus(results.users, viewerId)
                    : Promise.resolve(results.users)
            ]);
            return res.status(200).json({
                ...payload,
                data: { ...payload.data, posts: hydratedPosts, users: hydratedUsers }
            });
        }

        res.status(200).json(payload);
    } catch (err) {
        next(err);
    }
});

app.get("/api/v1/search/related/:postId", rateLimiter(3600, SEARCH_RATE_LIMIT_MAX), async (req, res, next) => {
    try {
        const { postId } = req.params;
        if (!/^[0-9a-fA-F]{24}$/.test(String(postId))) {
            return res.status(400).json({ success: false, message: "Invalid post id" });
        }
        const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 5, 1), 20);
        const target = await Post.findById(postId).select("title content tags communityId").lean();
        if (!target) {
            return res.status(404).json({ success: false, message: "Post not found" });
        }
        const hiddenCommunityIds = await communityVisibility.getHiddenPrivateCommunityIds(
            (req.user?._id || req.user?.id || "").toString(),
            { isAdmin: req.user?.role === "admin" }
        );
        if (target.communityId && hiddenCommunityIds.includes(target.communityId.toString())) {
            return res.status(404).json({ success: false, message: "Post not found" });
        }
        const relatedCommunityFilter = hiddenCommunityIds.length > 0 ? { communityId: { $nin: hiddenCommunityIds } } : {};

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
                moderationStatus: { $ne: "flagged_hidden" },
                ...relatedCommunityFilter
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
                moderationStatus: { $ne: "flagged_hidden" },
                ...relatedCommunityFilter
            })
                .select("title slug tags author media likesCount commentsCount createdAt")
                .sort({ createdAt: -1 })
                .limit(limit)
                .lean();
        }

        const hydratedRelated = await attachAuthorProfiles(related, internalServices);
        res.status(200).json({ success: true, data: hydratedRelated });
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
app.get("/api/v1/search/explore", optionalAuth, rateLimiter(3600, EXPLORE_RATE_LIMIT_MAX), async (req, res, next) => {
    try {
        const category = String(req.query.category || "all").toLowerCase().trim();
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(48, Math.max(1, Number.parseInt(req.query.limit, 10) || 24));
        const viewerId = (req.user?._id || req.user?.id || "").toString();

        let excludedAuthorIds = [];
        if (viewerId && /^[0-9a-fA-F]{24}$/.test(viewerId)) {
            const rels = await Relationship.find({
                $or: [
                    { follower: viewerId, $or: [{ status: { $in: ["blocked", "muted"] } }, { muted: true }] },
                    { following: viewerId, status: "blocked" },
                ],
            }).select("follower following").lean().catch(() => []);
            const hiddenSet = new Set();
            for (const r of rels) {
                const f = r.follower?.toString();
                const t = r.following?.toString();
                if (f && f !== viewerId) hiddenSet.add(f);
                if (t && t !== viewerId) hiddenSet.add(t);
            }
            excludedAuthorIds = [...hiddenSet];
        }

        const hiddenCommunityIds = await communityVisibility.getHiddenPrivateCommunityIds(viewerId, {
            isAdmin: req.user?.role === "admin",
        });

        const postQuery = {
            status: "published",
            isDeleted: { $ne: true },
            moderationStatus: { $ne: "flagged_hidden" },
            $or: [{ "media.0": { $exists: true } }, { image: { $exists: true, $ne: "" } }],
            ...(excludedAuthorIds.length > 0 ? { author: { $nin: excludedAuthorIds } } : {}),
            ...(hiddenCommunityIds.length > 0 ? { communityId: { $nin: hiddenCommunityIds } } : {}),
        };

        const listingQuery = {
            availability: "active",
            isDeleted: { $ne: true },
            moderationStatus: { $ne: "flagged_hidden" },
            "media.0": { $exists: true },
            ...(excludedAuthorIds.length > 0 ? { sellerId: { $nin: excludedAuthorIds } } : {}),
        };

        const [rawPosts, rawListings] = await Promise.all([
            category === "marketplace"
                ? Promise.resolve([])
                : Post.find(postQuery)
                    .select("title content slug tags author media image likesCount commentsCount repostsCount moderationStatus createdAt")
                    .sort({ createdAt: -1 })
                    .limit(120)
                    .lean(),
            category === "shorts"
                ? Promise.resolve([])
                : Listing.find(listingQuery)
                    .select("title description category listingType pricing media location sellerId savesCount availability moderationStatus createdAt")
                    .sort({ createdAt: -1 })
                    .limit(40)
                    .lean(),
        ]);

        let hydratedPosts = await attachAuthorProfiles(rawPosts, internalServices);
        if (viewerId && hydratedPosts.length > 0) {
            hydratedPosts = await attachPostViewerState(hydratedPosts, viewerId);
        }

        let hydratedListings = rawListings;
        const sellerIds = [...new Set(rawListings.map((l) => l.sellerId?.toString()).filter(Boolean))];
        if (sellerIds.length > 0) {
            const sellerProfiles = await internalServices.getUsersProfiles(sellerIds).catch(() => []);
            const sellerMap = new Map();
            if (Array.isArray(sellerProfiles)) {
                for (const u of sellerProfiles) {
                    const uid = (u?._id || u?.id || "").toString();
                    if (uid && !u.isFallback) sellerMap.set(uid, u);
                }
            } else if (sellerProfiles && typeof sellerProfiles === "object") {
                for (const [k, v] of Object.entries(sellerProfiles)) {
                    sellerMap.set(k, v);
                }
            }
            hydratedListings = rawListings.map((l) => ({
                ...l,
                seller: sellerMap.get(l.sellerId?.toString()) || null,
            }));
        }

        const result = normalizeExplorePins(hydratedPosts, hydratedListings, { category, page, limit });
        res.status(200).json({ success: true, ...result });
    } catch (err) {
        next(err);
    }
});

app.get("/api/v1/search/trending", async (req, res, next) => {
    try {
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        const hiddenCommunityIds = await communityVisibility.getHiddenPrivateCommunityIds(null);
        const trendingPosts = await Post.find({
            status: "published",
            isDeleted: { $ne: true },
            moderationStatus: { $ne: "flagged_hidden" },
            ...(hiddenCommunityIds.length > 0 ? { communityId: { $nin: hiddenCommunityIds } } : {}),
            createdAt: { $gte: thirtyDaysAgo }
        })
            .sort({ likesCount: -1, createdAt: -1 })
            .limit(40)
            .select("tags title likesCount commentsCount createdAt")
            .lean();

        const trends = aggregateTrendingTags(trendingPosts, 10);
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
Promise.all([connectDB(), connectRedis()])
    .then(() => {
        app.listen(PORT, () => {
            logger.info(`Search service running on port ${PORT}`);
        });
    })
    .catch((err) => {
        logger.error("Search Service Startup Failed", err);
        process.exit(1);
    });
