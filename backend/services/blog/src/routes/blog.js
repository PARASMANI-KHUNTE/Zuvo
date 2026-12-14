const express = require("express");
const router = express.Router();
const {
    createPost,
    getPosts,
    getPost,
    updatePost,
    deletePost,
    getInternalPost,
    aiWritingAssist,
    aiSummarizePost,
    aiArticleQA,
    getModerationQueue,
    reviewModeratedPost,
    votePoll,
    repostPost,
    getThread,
    getPostInsights
} = require("../controllers/blog");
const { authenticate, authorize, optionalAuth, requireInternalToken, rateLimiter, contextAuth } = require("@zuvo/shared");




/**
 * @openapi
 * /api/v1/blogs:
 *   get:
 *     tags: [Blogs]
 *     summary: Get all published posts
 *     responses:
 *       200:
 *         description: List of posts
 *   post:
 *     tags: [Blogs]
 *     summary: Create a new post
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [title, content]
 *             properties:
 *               title: { type: string }
 *               content: { type: string }
 *               tags: { type: array, items: { type: string } }
 *     responses:
 *       201:
 *         description: Post created successfully
 */
router.route("/")
    .post(
        authenticate,
        contextAuth.resolveOrgContext(["post:publish"], { optional: true }),
        contextAuth.resolveCommunityContext([], { optional: true, requireActiveMember: true }),
        createPost
    )
    .get(optionalAuth, getPosts);

router.post("/ai/assist", authenticate, rateLimiter(300, 20), aiWritingAssist);
router.get("/moderation/queue", authenticate, authorize("admin"), getModerationQueue);
router.patch("/moderation/:id", authenticate, authorize("admin"), reviewModeratedPost);
router.post("/:id/ai/summarize", rateLimiter(300, 20), aiSummarizePost);
router.post("/:id/ai/qa", rateLimiter(300, 20), aiArticleQA);
router.post("/:id/vote", authenticate, rateLimiter(300, 60), votePoll);
router.post("/:id/repost", authenticate, rateLimiter(300, 40), repostPost);
router.get("/:id/thread", optionalAuth, getThread);
router.get("/:id/insights", authenticate, rateLimiter(300, 120), getPostInsights);

// Internal route (service-to-service only)
router.use("/internal", requireInternalToken);
router.get("/internal/:id", getInternalPost);

/**
 * @openapi
 * /api/v1/blogs/{id}:
 *   get:
 *     tags: [Blogs]
 *     summary: Get a single post by ID or Slug
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Post details
 *   put:
 *     tags: [Blogs]
 *     summary: Update a post
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Post updated
 *   delete:
 *     tags: [Blogs]
 *     summary: Delete a post
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - name: id
 *         in: path
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Post deleted successfully
 */
router.route("/:id")
    .get(optionalAuth, getPost)
    .put(authenticate, updatePost)
    .delete(authenticate, deletePost);

module.exports = router;

