const { asyncHandler, MessageBus, audit, internalServices, attachAuthorProfiles, models, logger } = require("@zuvo/shared");
const { findPostByIdOrSlug } = require("../utils/findPostByIdOrSlug");
const Post = models.Post();

// @route   POST /api/v1/blogs
// @access  Private
exports.createPost = asyncHandler(async (req, res, next) => {
    logger.info(`createPost: Attempting post creation for user: ${req.user?._id || req.user?.id}`);
    const allowedFields = ["title", "content", "tags", "media", "status"];
    const createPayload = {};
    for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
            createPayload[field] = req.body[field];
        }
    }

    // Add author from authenticated user
    createPayload.author = req.user?._id || req.user?.id;

    const post = await Post.create(createPayload);

    // Audit Log
    await audit.logAudit({
        userId: req.user._id,
        action: "POST_CREATE",
        resource: "Post",
        resourceId: post._id,
        newData: post,
        ip: req.ip,
        userAgent: req.get("user-agent"),
        requestId: req.requestId
    });

    // Background Tasks
    await MessageBus.publish("zuvo_tasks", {
        type: "FEED_FANOUT",
        postId: post._id,
        authorId: req.user._id
    });

    await MessageBus.publish("zuvo_tasks", {
        type: "SEARCH_INDEX",
        postId: post._id,
        title: post.title
    });

    if (post.status === "published") {
        await MessageBus.publish("zuvo_tasks", {
            type: "AI_POST_ENRICH",
            postId: post._id
        });
    }

    await MessageBus.publish("zuvo_tasks", {
        type: "MODERATE_CONTENT",
        contentType: "post",
        targetId: post._id,
        text: `${post.title || ""}\n${post.content || ""}`,
        media: post.media || []
    });

    res.status(201).json({
        success: true,
        data: post
    });
});


// @route   GET /api/v1/blogs
// @access  Public
exports.getPosts = asyncHandler(async (req, res, next) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    // Support filtering by author
    const filter = { status: "published", isDeleted: { $ne: true }, moderationStatus: { $ne: "flagged_hidden" } };
    if (req.query.author) {
        filter.author = req.query.author;
    }

    // Support filtering by media type: type=image|video|audio|document or type=text (no media)
    const mediaType = (req.query.type || "").toLowerCase();
    if (mediaType === "text" || mediaType === "text-only") {
        filter.media = { $size: 0 };
    } else if (["image", "video", "audio", "document"].includes(mediaType)) {
        filter["media.type"] = mediaType;
    }

    const total = await Post.countDocuments(filter);

    const posts = await Post.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('title slug author tags content media createdAt likesCount commentsCount status aiSummary aiTags')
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
});

// @route   GET /api/v1/blogs/:slugOrId
// @access  Public
exports.getPost = asyncHandler(async (req, res, next) => {
    const post = await findPostByIdOrSlug(Post, req.params.id);

    if (!post || post.moderationStatus === "flagged_hidden" || post.status !== "published") {
        return res.status(404).json({ success: false, message: "Post not found" });
    }

    // DECOUPLING FIX: Manually compose author data
    const postWithAuthor = { ...post };
    postWithAuthor.author = await internalServices.getUserProfile(post.author);

    res.status(200).json({
        success: true,
        data: postWithAuthor
    });
});


// @route   PUT /api/v1/blogs/:id
// @access  Private
exports.updatePost = asyncHandler(async (req, res, next) => {
    let post = await Post.findById(req.params.id).lean();

    if (!post) {
        return res.status(404).json({ success: false, message: "Post not found" });
    }

    // Make sure user is post author
    if (post.author.toString() !== req.user._id.toString() && req.user.role !== "admin") {
        return res.status(403).json({ success: false, message: "Not authorized to update this post" });
    }

    const oldData = { ...post };

    const allowedFields = ["title", "content", "tags", "media", "status"];
    const updates = {};
    for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
            updates[field] = req.body[field];
        }
    }

    post = await Post.findByIdAndUpdate(req.params.id, updates, {
        new: true,
        runValidators: true
    });

    // Audit Log
    await audit.logAudit({
        userId: req.user._id,
        action: "POST_UPDATE",
        resource: "Post",
        resourceId: post._id,
        oldData,
        newData: post,
        ip: req.ip,
        userAgent: req.get("user-agent"),
        requestId: req.requestId
    });

    res.status(200).json({
        success: true,
        data: post
    });
});

// @route   DELETE /api/v1/blogs/:id
// @access  Private
exports.deletePost = asyncHandler(async (req, res, next) => {
    const post = await Post.findById(req.params.id);

    if (!post) {
        return res.status(404).json({ success: false, message: "Post not found" });
    }

    // Make sure user is post author
    if (post.author.toString() !== req.user._id.toString() && req.user.role !== "admin") {
        return res.status(403).json({ success: false, message: "Not authorized to delete this post" });
    }

    // Use softDelete plugin method
    await post.softDelete();

    // Audit Log
    await audit.logAudit({
        userId: req.user._id,
        action: "POST_DELETE",
        resource: "Post",
        resourceId: post._id,
        ip: req.ip,
        userAgent: req.get("user-agent"),
        requestId: req.requestId
    });

    res.status(200).json({
        success: true,
        data: {}
    });

});
// @route   GET /api/v1/blogs/internal/:id
// @access  Internal
exports.getInternalPost = asyncHandler(async (req, res, next) => {
    const post = await Post.findById(req.params.id).select("author title").lean();
    if (!post) {
        return res.status(404).json({ success: false, message: "Post not found" });
    }
    res.status(200).json({ success: true, data: post });
});

// @route   POST /api/v1/blogs/ai/assist
// @access  Private
exports.aiWritingAssist = asyncHandler(async (req, res) => {
    const { mode = "rewrite", prompt = "", content = "" } = req.body || {};
    const fallback = { text: content || prompt, tags: [], isFallback: true };
    const result = await internalServices.callAiMl(
        "/internal/ai/assist",
        { mode, prompt, content },
        fallback,
        req.requestId
    );
    res.status(200).json({ success: true, data: result });
});

// @route   POST /api/v1/blogs/:id/ai/summarize
// @access  Public
exports.aiSummarizePost = asyncHandler(async (req, res) => {
    const post = await findPostByIdOrSlug(Post, req.params.id);
    if (!post) {
        return res.status(404).json({ success: false, message: "Post not found" });
    }
    if (post.aiSummary) {
        return res.status(200).json({
            success: true,
            data: { summary: post.aiSummary, suggestedTags: post.aiTags || [] }
        });
    }
    const fallback = {
        summary: (post.content || "").slice(0, 220),
        suggestedTags: post.tags || [],
        isFallback: true
    };
    const result = await internalServices.callAiMl(
        "/internal/ai/summarize",
        { title: post.title, content: post.content },
        fallback,
        req.requestId
    );
    if (result?.summary && !result.isFallback) {
        await Post.findByIdAndUpdate(post._id, {
            aiSummary: result.summary,
            aiTags: result.suggestedTags || []
        }).catch(() => null);
    }
    res.status(200).json({ success: true, data: result });
});

// @route   POST /api/v1/blogs/:id/ai/qa
// @access  Public
exports.aiArticleQA = asyncHandler(async (req, res) => {
    const { question } = req.body || {};
    if (!question || !String(question).trim()) {
        return res.status(400).json({ success: false, message: "Question is required" });
    }
    const post = await findPostByIdOrSlug(Post, req.params.id);
    if (!post) {
        return res.status(404).json({ success: false, message: "Post not found" });
    }
    const fallback = {
        answer: (post.content || "").slice(0, 250) || "Unable to answer right now.",
        isFallback: true
    };
    const result = await internalServices.callAiMl(
        "/internal/ai/qa",
        { postId: post._id.toString(), title: post.title, content: post.content, question: String(question).trim() },
        fallback,
        req.requestId
    );
    res.status(200).json({ success: true, data: result });
});

// @route   GET /api/v1/blogs/moderation/queue
// @access  Admin
exports.getModerationQueue = asyncHandler(async (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);
    const skip = (page - 1) * limit;
    const filter = {
        moderationStatus: { $in: ["needs_review", "flagged_hidden"] },
        isDeleted: { $ne: true }
    };
    const [flagged, total] = await Promise.all([
        Post.find(filter)
            .sort({ moderationScore: -1, createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .select("title slug author moderationStatus moderationScore createdAt")
            .lean(),
        Post.countDocuments(filter)
    ]);

    res.status(200).json({
        success: true,
        count: flagged.length,
        total,
        page,
        pages: Math.ceil(total / limit),
        data: flagged
    });
});

// @route   PATCH /api/v1/blogs/moderation/:id
// @access  Admin
exports.reviewModeratedPost = asyncHandler(async (req, res) => {
    const { decision } = req.body || {};
    if (!["approved", "flagged_hidden"].includes(decision)) {
        return res.status(400).json({ success: false, message: "Decision must be approved or flagged_hidden" });
    }
    const updated = await Post.findByIdAndUpdate(
        req.params.id,
        { moderationStatus: decision },
        { new: true }
    ).select("title moderationStatus moderationScore");

    if (!updated) {
        return res.status(404).json({ success: false, message: "Post not found" });
    }
    await audit.logAudit({
        userId: req.user._id || req.user.id,
        action: "POST_MODERATE",
        resource: "Post",
        resourceId: updated._id,
        newData: { moderationStatus: decision },
        ip: req.ip,
        userAgent: req.get("user-agent"),
        requestId: req.requestId
    });
    res.status(200).json({ success: true, data: updated });
});
