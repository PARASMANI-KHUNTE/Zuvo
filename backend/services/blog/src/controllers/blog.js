const { asyncHandler, MessageBus, audit, internalServices, redisClient, richPosts, models, logger, communityVisibility } = require("@zuvo/shared");
const { findPostByIdOrSlug } = require("../utils/findPostByIdOrSlug");
const Post = models.Post();
const PollVote = models.PollVote();

const POST_LIST_SELECT =
    "title slug author authorType organizationId communityId postFlair isPinnedInCommunity commentsLocked removalRuleId tags content media createdAt likesCount commentsCount repostsCount status aiSummary aiTags postType poll threadRootId threadParentId threadOrder repostOfPostId quotedPostId";

function normalizePollPayload(rawPoll) {
    if (!rawPoll || typeof rawPoll !== "object") return undefined;
    const rawOptions = Array.isArray(rawPoll.options) ? rawPoll.options : [];
    const cleanedOptions = rawOptions
        .map((opt, idx) => {
            const text = typeof opt === "string" ? opt.trim() : String(opt?.text || "").trim();
            if (!text) return null;
            return {
                id: typeof opt === "object" && opt?.id ? String(opt.id).slice(0, 32) : `opt_${idx + 1}`,
                text: text.slice(0, 100),
                votesCount: 0,
            };
        })
        .filter(Boolean)
        .slice(0, 4);

    if (cleanedOptions.length < 2) {
        return null;
    }

    const durationHours = Math.min(Math.max(Number(rawPoll.durationHours) || 24, 1), 168);
    const expiresAt = rawPoll.expiresAt
        ? new Date(rawPoll.expiresAt)
        : new Date(Date.now() + durationHours * 3600 * 1000);

    return {
        question: String(rawPoll.question || "").trim().slice(0, 200),
        options: cleanedOptions,
        expiresAt,
        allowMultiple: Boolean(rawPoll.allowMultiple),
        totalVotes: 0,
    };
}

async function publishPostSideEffects(post, actorId, { ip, userAgent, requestId } = {}) {
    await audit.logAudit({
        userId: actorId,
        action: "POST_CREATE",
        resource: "Post",
        resourceId: post._id,
        newData: post,
        ip,
        userAgent,
        requestId
    });

    if (post.status === "published") {
        await MessageBus.publish("zuvo_tasks", {
            type: "FEED_FANOUT",
            postId: post._id,
            authorId: actorId
        });

        await MessageBus.publish("zuvo_tasks", {
            type: "SEARCH_INDEX",
            postId: post._id,
            title: post.title || String(post.content || "").slice(0, 80)
        });

        await MessageBus.publish("zuvo_tasks", {
            type: "AI_POST_ENRICH",
            postId: post._id
        });
    }

    await MessageBus.publish("zuvo_tasks", {
        type: "MODERATE_CONTENT",
        contentType: "post",
        targetId: post._id,
        communityId: post.communityId ? post.communityId.toString() : null,
        text: `${post.title || ""}\n${post.content || ""}`,
        media: post.media || []
    });
}

// @route   POST /api/v1/blogs
// @access  Private
exports.createPost = asyncHandler(async (req, res, next) => {
    logger.info(`createPost: Attempting post creation for user: ${req.user?._id || req.user?.id}`);
    const allowedFields = [
        "postType", "title", "content", "tags", "media", "status",
        "threadRootId", "threadParentId", "threadOrder", "quotedPostId",
        "postFlair"
    ];
    const createPayload = {};
    for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
            createPayload[field] = req.body[field];
        }
    }

    const postType = ["article", "micro", "thread", "poll", "repost"].includes(createPayload.postType)
        ? createPayload.postType
        : "article";
    createPayload.postType = postType;

    if (postType === "article" && !String(createPayload.title || "").trim()) {
        return res.status(400).json({ success: false, message: "Title is required for articles" });
    }

    if (postType === "poll") {
        const pollDoc = normalizePollPayload(req.body.poll);
        if (!pollDoc) {
            return res.status(400).json({ success: false, message: "Polls require 2 to 4 non-empty options" });
        }
        createPayload.poll = pollDoc;
        if (!String(createPayload.content || "").trim()) {
            createPayload.content = pollDoc.question || "Poll";
        }
    }

    const actorId = req.user?._id || req.user?.id;
    createPayload.author = actorId;
    if (req.orgContext?.orgId) {
        createPayload.authorType = "organization";
        createPayload.organizationId = req.orgContext.orgId;
    } else {
        createPayload.authorType = "user";
        createPayload.organizationId = null;
    }
    if (req.communityContext?.communityId) {
        createPayload.communityId = req.communityContext.communityId;
        createPayload.postFlair = String(createPayload.postFlair || "").trim().slice(0, 40);
    }

    const post = await Post.create(createPayload);
    if (post.communityId && post.status === "published") {
        await models.Community().findByIdAndUpdate(post.communityId, { $inc: { postsCount: 1 } }).catch(() => null);
    }

    // Chained multi-post thread creation in a single atomic call when threadItems[] is passed
    const extraThreadItems = Array.isArray(req.body.threadItems) ? req.body.threadItems.slice(0, 10) : [];
    const createdThreadPosts = [post];
    if (extraThreadItems.length > 0) {
        if (!post.threadRootId) {
            post.postType = "thread";
            post.threadRootId = post._id;
            post.threadOrder = 0;
            await post.save();
        }
        let parentId = post._id;
        for (let i = 0; i < extraThreadItems.length; i++) {
            const item = extraThreadItems[i];
            if (!item || !String(item.content || "").trim()) continue;
            const child = await Post.create({
                postType: "thread",
                title: "",
                content: String(item.content).trim(),
                tags: Array.isArray(item.tags) ? item.tags : createPayload.tags || [],
                media: Array.isArray(item.media) ? item.media : [],
                status: createPayload.status || "published",
                author: actorId,
                authorType: createPayload.authorType,
                organizationId: createPayload.organizationId || null,
                communityId: createPayload.communityId || null,
                postFlair: createPayload.postFlair || "",
                threadRootId: post.threadRootId || post._id,
                threadParentId: parentId,
                threadOrder: i + 1,
            });
            parentId = child._id;
            createdThreadPosts.push(child);
        }
    }

    for (const p of createdThreadPosts) {
        await publishPostSideEffects(p, actorId, {
            ip: req.ip,
            userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
            requestId: req.requestId
        });
    }

    res.status(201).json({
        success: true,
        data: post,
        ...(createdThreadPosts.length > 1 ? { thread: createdThreadPosts } : {}),
    });
});


// @route   GET /api/v1/blogs
// @access  Public
exports.getPosts = asyncHandler(async (req, res, next) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 10, 1), 50);
    const skip = (page - 1) * limit;

    const requesterId = (req.user?._id || req.user?.id || "").toString();
    const rawAuthor = req.query.author === "me" && requesterId ? requesterId : req.query.author;
    const requestedStatus = String(req.query.status || "published").toLowerCase();

    const filter = { isDeleted: { $ne: true }, moderationStatus: { $ne: "flagged_hidden" } };
    if (req.query.organizationId && /^[0-9a-fA-F]{24}$/.test(String(req.query.organizationId))) {
        filter.organizationId = String(req.query.organizationId);
    }
    const isAdmin = req.user?.role === "admin";
    const hiddenCommunityIds = await communityVisibility.getHiddenPrivateCommunityIds(requesterId, { isAdmin });
    if (req.query.communityId && /^[0-9a-fA-F]{24}$/.test(String(req.query.communityId))) {
        const requestedCommunityId = String(req.query.communityId);
        if (hiddenCommunityIds.includes(requestedCommunityId)) {
            return res.status(403).json({ success: false, message: "Private community membership required" });
        }
        filter.communityId = requestedCommunityId;
    } else if (hiddenCommunityIds.length > 0) {
        filter.communityId = { $nin: hiddenCommunityIds };
    }
    if (rawAuthor) {
        if (!/^[0-9a-fA-F]{24}$/.test(String(rawAuthor))) {
            return res.status(400).json({ success: false, message: "Invalid author id" });
        }
        filter.author = String(rawAuthor);
    }

    if (requestedStatus === "draft" && requesterId && filter.author === requesterId) {
        filter.status = "draft";
        delete filter.moderationStatus;
    } else {
        filter.status = "published";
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
        .select(POST_LIST_SELECT)
        .lean();

    const hydratedPosts = await richPosts.hydrateRichPosts(posts, requesterId);

    res.status(200).json({
        success: true,
        count: posts.length,
        total,
        page,
        pages: Math.ceil(total / limit),
        data: hydratedPosts
    });
});

// @route   GET /api/v1/blogs/:slugOrId
// @access  Public
exports.getPost = asyncHandler(async (req, res, next) => {
    const post = await findPostByIdOrSlug(Post, req.params.id);
    const requesterId = (req.user?._id || req.user?.id || "").toString();
    const isAdmin = req.user?.role === "admin";
    const isOwner = Boolean(requesterId && post?.author?.toString() === requesterId);

    if (
        !post ||
        (post.moderationStatus === "flagged_hidden" && !isAdmin) ||
        (post.status !== "published" && !isOwner && !isAdmin)
    ) {
        return res.status(404).json({ success: false, message: "Post not found" });
    }
    if (post.communityId && !(await communityVisibility.canAccessCommunityContent(post.communityId, requesterId, { isAdmin }))) {
        return res.status(404).json({ success: false, message: "Post not found" });
    }

    const [hydratedPost] = await richPosts.hydrateRichPosts([post], requesterId);

    res.status(200).json({
        success: true,
        data: hydratedPost
    });
});


// @route   PUT /api/v1/blogs/:id
// @access  Private
exports.updatePost = asyncHandler(async (req, res, next) => {
    const actorId = (req.user._id || req.user.id).toString();
    let post = await Post.findById(req.params.id);

    if (!post) {
        return res.status(404).json({ success: false, message: "Post not found" });
    }

    // Make sure user is post author
    if (post.author.toString() !== actorId && req.user.role !== "admin") {
        return res.status(403).json({ success: false, message: "Not authorized to update this post" });
    }

    const oldData = post.toObject();
    const wasPublished = post.status === "published";

    const allowedFields = ["title", "content", "tags", "media", "status"];
    for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
            post[field] = req.body[field];
        }
    }

    await post.save();

    // Audit Log
    await audit.logAudit({
        userId: actorId,
        action: "POST_UPDATE",
        resource: "Post",
        resourceId: post._id,
        oldData,
        newData: post,
        ip: req.ip,
        userAgent: req.get("user-agent"),
        requestId: req.requestId
    });

    if (post.status === "published") {
        await MessageBus.publish("zuvo_tasks", {
            type: "SEARCH_INDEX",
            postId: post._id,
            title: post.title
        }).catch(() => null);

        await MessageBus.publish("zuvo_tasks", {
            type: "AI_POST_ENRICH",
            postId: post._id
        }).catch(() => null);

        if (!wasPublished) {
            await MessageBus.publish("zuvo_tasks", {
                type: "FEED_FANOUT",
                postId: post._id,
                authorId: post.author
            }).catch(() => null);
        }
    }

    await MessageBus.publish("zuvo_tasks", {
        type: "MODERATE_CONTENT",
        contentType: "post",
        targetId: post._id,
        text: `${post.title || ""}\n${post.content || ""}`,
        media: post.media || []
    }).catch(() => null);

    res.status(200).json({
        success: true,
        data: post
    });
});

// @route   DELETE /api/v1/blogs/:id
// @access  Private
exports.deletePost = asyncHandler(async (req, res, next) => {
    const actorId = (req.user._id || req.user.id).toString();
    const post = await Post.findById(req.params.id);

    if (!post) {
        return res.status(404).json({ success: false, message: "Post not found" });
    }

    // Make sure user is post author
    if (post.author.toString() !== actorId && req.user.role !== "admin") {
        return res.status(403).json({ success: false, message: "Not authorized to delete this post" });
    }

    // Use softDelete plugin method
    await post.softDelete();

    // Audit Log
    await audit.logAudit({
        userId: actorId,
        action: "POST_DELETE",
        resource: "Post",
        resourceId: post._id,
        ip: req.ip,
        userAgent: req.get("user-agent"),
        requestId: req.requestId
    });

    await MessageBus.publish("zuvo_tasks", {
        type: "SEARCH_INDEX",
        postId: post._id
    }).catch(() => null);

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
    if (!post || post.status !== "published" || post.moderationStatus === "flagged_hidden") {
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
    if (!post || post.status !== "published" || post.moderationStatus === "flagged_hidden") {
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
    const updated = await Post.findOneAndUpdate(
        { _id: req.params.id, isDeleted: { $ne: true } },
        { moderationStatus: decision },
        { new: true }
    ).select("title author status moderationStatus moderationScore");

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
    await MessageBus.publish("zuvo_tasks", {
        type: "SEARCH_INDEX",
        postId: updated._id
    }).catch(() => null);
    if (decision === "approved" && updated.status === "published") {
        await MessageBus.publish("zuvo_tasks", {
            type: "FEED_FANOUT",
            postId: updated._id,
            authorId: updated.author
        }).catch(() => null);
    }
    res.status(200).json({ success: true, data: updated });
});

// @route   POST /api/v1/blogs/:id/vote
// @access  Private
exports.votePoll = asyncHandler(async (req, res) => {
    const postId = req.params.id;
    const optionId = String(req.body?.optionId || "").trim();
    const userId = (req.user?._id || req.user?.id || "").toString();

    if (!/^[0-9a-fA-F]{24}$/.test(String(postId))) {
        return res.status(400).json({ success: false, message: "Invalid post id" });
    }
    if (!optionId) {
        return res.status(400).json({ success: false, message: "optionId is required" });
    }

    const post = await Post.findById(postId).select("postType status poll").lean();
    if (!post || post.status !== "published" || post.postType !== "poll" || !post.poll?.options?.length) {
        return res.status(404).json({ success: false, message: "Active poll not found" });
    }

    if (post.poll.expiresAt && new Date(post.poll.expiresAt).getTime() <= Date.now()) {
        return res.status(400).json({ success: false, message: "This poll has ended" });
    }

    const validOption = post.poll.options.some((opt) => opt.id === optionId);
    if (!validOption) {
        return res.status(400).json({ success: false, message: "Invalid poll option" });
    }

    try {
        await PollVote.create({ postId, userId, optionId });
    } catch (err) {
        if (err?.code === 11000) {
            return res.status(409).json({ success: false, message: "You have already voted on this poll" });
        }
        throw err;
    }

    const updatedPost = await Post.findOneAndUpdate(
        { _id: postId, "poll.options.id": optionId },
        { $inc: { "poll.options.$.votesCount": 1, "poll.totalVotes": 1 } },
        { new: true }
    )
        .select("poll")
        .lean();

    if (redisClient?.isOpen) {
        redisClient.hIncrBy(`poll:counts:${postId}`, optionId, 1).catch(() => null);
    }

    res.status(200).json({
        success: true,
        data: {
            postId,
            poll: updatedPost?.poll || post.poll,
            viewerPollVote: optionId,
        },
    });
});

// @route   POST /api/v1/blogs/:id/repost
// @access  Private
exports.repostPost = asyncHandler(async (req, res) => {
    const targetId = req.params.id;
    const actorId = (req.user?._id || req.user?.id || "").toString();
    const quoteContent = typeof req.body?.quoteContent === "string" ? req.body.quoteContent.trim() : "";

    const target = await Post.findById(targetId).select("_id status title content author").lean();
    if (!target || target.status !== "published") {
        return res.status(404).json({ success: false, message: "Post not found" });
    }

    if (!quoteContent) {
        const existingRepost = await Post.findOne({
            postType: "repost",
            author: actorId,
            repostOfPostId: target._id,
            isDeleted: { $ne: true },
        }).lean();
        if (existingRepost) {
            const [hydratedExisting] = await richPosts.hydrateRichPosts([existingRepost], actorId);
            return res.status(200).json({
                success: true,
                duplicate: true,
                data: hydratedExisting,
            });
        }
    }

    const created = await Post.create({
        postType: "repost",
        title: "",
        content: quoteContent,
        author: actorId,
        status: "published",
        tags: Array.isArray(req.body?.tags) ? req.body.tags : [],
        ...(quoteContent ? { quotedPostId: target._id } : { repostOfPostId: target._id }),
    });

    await Post.findByIdAndUpdate(target._id, { $inc: { repostsCount: 1 } });

    await publishPostSideEffects(created, actorId, {
        ip: req.ip,
        userAgent: typeof req.get === "function" ? req.get("user-agent") : "",
        requestId: req.requestId,
    });

    const [hydrated] = await richPosts.hydrateRichPosts([created.toObject ? created.toObject() : created], actorId);
    res.status(201).json({
        success: true,
        data: hydrated,
    });
});

// @route   GET /api/v1/blogs/:id/thread
// @access  Public
exports.getThread = asyncHandler(async (req, res) => {
    const post = await Post.findById(req.params.id).select("_id threadRootId status moderationStatus communityId").lean();
    if (!post || post.status !== "published" || post.moderationStatus === "flagged_hidden") {
        return res.status(404).json({ success: false, message: "Post not found" });
    }
    const threadViewerId = (req.user?._id || req.user?.id || "").toString();
    if (
        post.communityId &&
        !(await communityVisibility.canAccessCommunityContent(post.communityId, threadViewerId, {
            isAdmin: req.user?.role === "admin",
        }))
    ) {
        return res.status(404).json({ success: false, message: "Post not found" });
    }
    const rootId = post.threadRootId || post._id;
    const items = await Post.find({
        $or: [{ _id: rootId }, { threadRootId: rootId }],
        status: "published",
        isDeleted: { $ne: true },
        moderationStatus: { $ne: "flagged_hidden" },
    })
        .sort({ threadOrder: 1, createdAt: 1 })
        .select(POST_LIST_SELECT)
        .lean();

    const viewerId = (req.user?._id || req.user?.id || "").toString();
    const hydrated = await richPosts.hydrateRichPosts(items, viewerId);
    res.status(200).json({
        success: true,
        data: hydrated,
    });
});

// @route   GET /api/v1/blogs/:id/insights
// @access  Private (Author or Admin)
exports.getPostInsights = asyncHandler(async (req, res) => {
    const actorId = (req.user?._id || req.user?.id || "").toString();
    const post = await Post.findById(req.params.id)
        .select("title slug postType author likesCount commentsCount repostsCount createdAt status")
        .lean();

    if (!post) {
        return res.status(404).json({ success: false, message: "Post not found" });
    }
    if (post.author.toString() !== actorId && req.user?.role !== "admin") {
        return res.status(403).json({ success: false, message: "Only the post author can view detailed insights" });
    }

    const SavedPost = models.SavedPost();
    const savesCount = await SavedPost.countDocuments({ post: post._id });

    let impressions = 0;
    let totalDwellMs = 0;
    let readSessions = 0;
    if (redisClient?.isOpen) {
        const [dwellHash, impRaw] = await Promise.all([
            redisClient.hGetAll(`post:dwell:${post._id}`).catch(() => null),
            redisClient.get(`post:impressions:${post._id}`).catch(() => null),
        ]);
        totalDwellMs = Number(dwellHash?.totalMs) || 0;
        readSessions = Number(dwellHash?.sessions || dwellHash?.views) || 0;
        impressions = Number(impRaw) || Number(dwellHash?.impressions) || 0;
    }

    const engagementTotal = (post.likesCount || 0) + (post.commentsCount || 0) + (post.repostsCount || 0) + savesCount;
    const effectiveImpressions = impressions > 0 ? impressions : Math.max(engagementTotal, 0);

    res.status(200).json({
        success: true,
        data: {
            postId: post._id,
            title: post.title || "",
            postType: post.postType || "article",
            impressions: effectiveImpressions,
            likesCount: post.likesCount || 0,
            commentsCount: post.commentsCount || 0,
            repostsCount: post.repostsCount || 0,
            savesCount,
            totalDwellMs,
            avgReadSeconds: readSessions > 0 ? Number((totalDwellMs / readSessions / 1000).toFixed(1)) : 0,
            engagementRate: effectiveImpressions > 0 ? Number(((engagementTotal / effectiveImpressions) * 100).toFixed(1)) : 0,
            saveRate: effectiveImpressions > 0 ? Number(((savesCount / effectiveImpressions) * 100).toFixed(1)) : 0,
        },
    });
});
