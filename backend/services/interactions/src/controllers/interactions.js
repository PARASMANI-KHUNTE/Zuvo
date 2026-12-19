const { asyncHandler, MessageBus, audit, internalServices, models, redisClient, logger, attachViewerFollowStatus } = require("@zuvo/shared");
const { acceptedRelationshipFilter } = require("../utils/followQueries");
const Comment = models.Comment();
const Relationship = models.Relationship();
const Like = models.Like();
const Report = models.Report();
const Post = models.Post();
const User = models.User();
const SkillEndorsement = models.SkillEndorsement();
const Recommendation = models.Recommendation();

/**
 * @desc    Add comment to a post
 * @route   POST /api/v1/interactions/comments
 * @access  Private
 */
exports.addComment = asyncHandler(async (req, res, next) => {
    const { postId, content, parentCommentId } = req.body;
    const actorId = (req.user.id || req.user._id).toString();

    if (!postId || !content || !String(content).trim()) {
        return res.status(400).json({ success: false, message: "postId and content are required" });
    }

    const post = await Post.findOne({
        _id: postId,
        status: "published",
        isDeleted: { $ne: true },
        moderationStatus: { $ne: "flagged_hidden" }
    }).select("author media commentsLocked").lean().catch(() => null);
    if (!post) {
        return res.status(404).json({ success: false, message: "Post not found" });
    }
    if (post.commentsLocked) {
        return res.status(403).json({ success: false, message: "Comments are locked on this post" });
    }

    const blocked = await Relationship.exists({
        status: "blocked",
        $or: [
            { follower: actorId, following: post.author },
            { follower: post.author, following: actorId }
        ]
    });
    if (blocked) {
        return res.status(403).json({ success: false, message: "Cannot interact with blocked user's post" });
    }

    const comment = await Comment.create({
        post: postId,
        user: actorId,
        content: String(content).trim(),
        parentComment: parentCommentId || null
    });

    // Increment comment counter atomically in Redis
    await redisClient.incr(`post:${postId}:comments`);

    try {
        if (post.author.toString() !== actorId) {
            await MessageBus.publish("zuvo_tasks", {
                type: "NOTIFICATION",
                userId: post.author.toString(),
                notificationType: "COMMENT",
                actorId,
                content: `commented on your post: "${String(content).trim().substring(0, 30)}${String(content).trim().length > 30 ? "..." : ""}"`,
                targetId: postId,
                targetImage: post.media?.[0]?.url
            });
        }
    } catch (notifyErr) {
        logger.warn(`Failed to send comment notification: ${notifyErr.message}`);
    }

    // Publish sync task for DB update
    await MessageBus.publish("zuvo_tasks", {
        type: "COMMENT_CREATED",
        postId,
        commentId: comment._id
    });

    await MessageBus.publish("zuvo_tasks", {
        type: "MODERATE_CONTENT",
        contentType: "comment",
        targetId: comment._id,
        text: content
    });

    res.status(201).json({ success: true, data: comment });
});

/**
 * @desc    Like or Dislike a post (with atomic Redis counters)
 * @route   POST /api/v1/interactions/like
 * @access  Private
 * FIX G3: Separate like/dislike counters to handle state transitions correctly
 */
exports.toggleLike = asyncHandler(async (req, res, next) => {
    const { postId, action } = req.body; // action: 'like', 'unlike', or 'dislike'
    const userId = req.user.id || req.user._id;

    if (!postId || !["like", "unlike", "dislike"].includes(action)) {
        return res.status(400).json({ success: false, message: "postId and action (like/unlike/dislike) are required" });
    }

    const likeKey = `post:${postId}:likes`;
    const dislikeKey = `post:${postId}:dislikes`;
    const userVotedKey = `post:${postId}:user:${userId}:voted`;

    const existingVote = await redisClient.get(userVotedKey);
    const existingPersistedVote = await Like.findOne({ user: userId, post: postId }).select('action').lean();
    const currentVote = existingVote || existingPersistedVote?.action;
    let likesDelta = 0;

    if (action === "unlike") {
        if (currentVote === "like") {
            await redisClient.decr(likeKey);
            likesDelta = -1;
            await redisClient.del(userVotedKey);
            await Like.deleteOne({ user: userId, post: postId });
            await MessageBus.publish("zuvo_tasks", {
                type: "LIKE_TOGGLE",
                postId,
                action: "unlike",
                userId,
                likesDelta
            });
        }
        const [likesVal, dislikesVal] = await Promise.all([
            redisClient.get(likeKey).catch(() => "0"),
            redisClient.get(dislikeKey).catch(() => "0"),
        ]);
        return res.status(200).json({
            success: true,
            message: "like removed",
            data: { likes: Math.max(0, Number(likesVal) || 0), dislikes: Math.max(0, Number(dislikesVal) || 0) },
        });
    }

    if (currentVote === action) {
        // Undo the same vote (toggle off)
        if (action === "like") {
            await redisClient.decr(likeKey);
            likesDelta = -1;
        }
        else await redisClient.decr(dislikeKey);
        await redisClient.del(userVotedKey);
        await Like.deleteOne({ user: userId, post: postId });
        await MessageBus.publish("zuvo_tasks", {
            type: "LIKE_TOGGLE",
            postId,
            action,
            userId,
            likesDelta
        });
        const [likesVal, dislikesVal] = await Promise.all([
            redisClient.get(likeKey).catch(() => "0"),
            redisClient.get(dislikeKey).catch(() => "0"),
        ]);
        return res.status(200).json({
            success: true,
            message: `${action} removed`,
            data: { likes: Math.max(0, Number(likesVal) || 0), dislikes: Math.max(0, Number(dislikesVal) || 0) },
        });
    }

    if (currentVote) {
        // Switching vote: undo old vote first
        if (currentVote === "like") {
            await redisClient.decr(likeKey);
            likesDelta -= 1;
        }
        else await redisClient.decr(dislikeKey);
    }

    // Apply new vote
    if (action === "like") {
        await redisClient.incr(likeKey);
        likesDelta += 1;
    }
    else await redisClient.incr(dislikeKey);
    await redisClient.set(userVotedKey, action);
    await Like.findOneAndUpdate(
        { user: userId, post: postId },
        { user: userId, post: postId, action },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    const [likes, dislikes] = await Promise.all([
        redisClient.get(likeKey),
        redisClient.get(dislikeKey)
    ]);

    // Publish sync task for DB update
    await MessageBus.publish("zuvo_tasks", {
        type: "LIKE_TOGGLE",
        postId,
        action, // 'like' or 'dislike'
        userId,
        likesDelta
    });

    res.status(200).json({
        success: true,
        message: `Post ${action}d`,
        data: { likes: parseInt(likes) || 0, dislikes: parseInt(dislikes) || 0 }
    });
});

/**
 * @desc    Generate a shareable link
 * @route   GET /api/v1/interactions/share/:postId
 * @access  Public
 */
exports.generateShareLink = asyncHandler(async (req, res, next) => {
    const { postId } = req.params;
    const shareUrl = `${process.env.CLIENT_URL || "http://localhost:3000"}/post/${postId}?ref=app`;

    res.status(200).json({ success: true, data: { shareUrl } });
});

/**
 * @desc    Follow or Unfollow a user
 * @route   POST /api/v1/interactions/follow
 * @access  Private
 */
exports.toggleFollow = asyncHandler(async (req, res, next) => {
    const { userId } = req.body;
    const followerId = req.user.id || req.user._id;

    if (!userId) {
        return res.status(400).json({ success: false, message: "userId is required" });
    }

    if (userId.toString() === followerId.toString()) {
        return res.status(400).json({ success: false, message: "You cannot follow yourself" });
    }

    // 1. Fetch target user to check privacy and existence
    const targetUser = await internalServices.getInternalUser(userId);
    if (!targetUser || targetUser.isFallback || (targetUser.accountStatus && targetUser.accountStatus !== "active")) {
        return res.status(404).json({ success: false, message: "User not found" });
    }

    const blocked = await Relationship.exists({
        status: "blocked",
        $or: [
            { follower: followerId, following: userId },
            { follower: userId, following: followerId }
        ]
    });
    if (blocked) {
        return res.status(403).json({ success: false, message: "Follow unavailable due to block settings" });
    }

    // 2. Check for existing relationship (preserve mute-only doc)
    const existing = await Relationship.findOne({ follower: followerId, following: userId });

    // 3. IDEMPOTENCY & TOGGLE LOGIC:
    if (existing && existing.status !== "muted") {
        if (existing.status === "blocked") {
            return res.status(403).json({ success: false, message: "Unblock user before following" });
        }
        if (existing.status === "requested" && !targetUser.isPrivate) {
            existing.status = "following";
            await existing.save();

            await MessageBus.publish("zuvo_tasks", {
                type: "FOLLOW_ACCEPTED",
                followerId: followerId,
                followingId: userId
            });
            return res.status(200).json({ success: true, status: "following", message: "Request upgraded to follow" });
        }

        if (existing.muted) {
            existing.status = "muted";
            await existing.save();
        } else {
            await Relationship.deleteOne({ _id: existing._id });
        }
        await MessageBus.publish("zuvo_tasks", {
            type: "UNFOLLOW",
            followerId: followerId,
            followingId: userId
        });
        return res.status(200).json({ success: true, status: "none", message: "Unfollowed/Request cancelled" });
    }

    // 4. Create new relationship (or upgrade mute-only row)
    const status = targetUser.isPrivate ? "requested" : "following";

    try {
        if (existing && existing.status === "muted") {
            existing.status = status;
            await existing.save();
        } else {
            await Relationship.create({
                follower: followerId,
                following: userId,
                status
            });
        }

        if (status === "following") {
            await MessageBus.publish("zuvo_tasks", {
                type: "FOLLOW",
                followerId: followerId,
                followingId: userId
            });
        } else {
            await MessageBus.publish("zuvo_tasks", {
                type: "FOLLOW_REQUEST",
                followerId: followerId,
                followingId: userId
            });
        }

        return res.status(200).json({ success: true, status, message: status === "requested" ? "Request sent" : "Followed successfully" });
    } catch (err) {
        // Handle race condition (duplicate key error)
        if (err.code === 11000) {
            const retryExisting = await Relationship.findOne({ follower: followerId, following: userId }).select('status').lean();
            return res.status(200).json({
                success: true,
                status: retryExisting?.status || "none",
                message: "Idempotent response (concurrency handled)"
            });
        }
        throw err;
    }
});

/**
 * @desc    Get pending follow requests for current user
 * @route   GET /api/v1/interactions/requests
 * @access  Private
 */
exports.getFollowRequests = asyncHandler(async (req, res, next) => {
    const userId = req.user.id || req.user._id;
    const requests = await Relationship.find({ following: userId, status: "requested" })
        .sort({ createdAt: -1 })
        .select('follower createdAt')
        .lean();

    // Enrich with profiles via internal service
    const followerIds = requests.map(r => r.follower);
    const profiles = await internalServices.getUsersProfiles(followerIds);

    // Deterministic ID-based mapping
    const profileMap = new Map(profiles.map(p => [p.id.toString(), p]));

    const enrichedRequests = requests.map(req => ({
        id: req._id,
        followerId: req.follower,
        user: profileMap.get(req.follower.toString()),
        createdAt: req.createdAt
    }));

    res.status(200).json({ success: true, data: enrichedRequests });
});

/**
 * @desc    Accept or Reject follow request
 * @route   PUT /api/v1/interactions/requests/:requestId/:action
 * @access  Private
 */
exports.handleFollowRequest = asyncHandler(async (req, res, next) => {
    const { requestId, action } = req.params; // action: 'accept' or 'reject'
    const userId = req.user.id || req.user._id;

    const request = await Relationship.findById(requestId);

    if (!request || request.following.toString() !== userId.toString() || request.status !== "requested") {
        return res.status(404).json({ success: false, message: "Follow request not found or unauthorized" });
    }

    if (action === "accept") {
        request.status = "following";
        await request.save();

        // 2. Publish event for count updates & notifications
        await MessageBus.publish("zuvo_tasks", {
            type: "FOLLOW_ACCEPTED",
            followerId: request.follower,
            followingId: req.user._id
        });

        return res.status(200).json({ success: true, message: `Follow request ${action}ed` });
    } else if (action === "reject") {
        await Relationship.deleteOne({ _id: request._id });
        return res.status(200).json({ success: true, message: "Follow request rejected" });
    }

    res.status(400).json({ success: false, message: "Invalid action" });
});

/**
 * @desc    Get followers and following count/status for a user
 * @route   GET /api/v1/interactions/relationships/:userId
 * @access  Public
 */
exports.getRelationships = asyncHandler(async (req, res, next) => {
    const { userId } = req.params;
    const currentUserId = req.user?.id || req.user?._id;

    const [followersCount, followingCount, relationship] = await Promise.all([
        Relationship.countDocuments({ following: userId, status: "following" }),
        Relationship.countDocuments({ follower: userId, status: "following" }),
        currentUserId ? Relationship.findOne({ follower: currentUserId, following: userId }).select('status muted').lean() : Promise.resolve(null)
    ]);

    res.status(200).json({
        success: true,
        data: {
            followersCount,
            followingCount,
            isFollowing: relationship?.status === "following",
            followStatus: relationship?.status || "none",
            isBlocked: relationship?.status === "blocked",
            isMuted: Boolean(relationship?.muted || relationship?.status === "muted")
        }
    });
});

/**
 * @desc    Get comments for a post
 * @route   GET /api/v1/interactions/comments/:postId
 * @access  Public
 */
exports.getComments = asyncHandler(async (req, res, next) => {
    const { postId } = req.params;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);
    const skip = (page - 1) * limit;

    const comments = await Comment.find({
        post: postId,
        parentComment: null,
        isDeleted: { $ne: true },
        moderationStatus: { $ne: "flagged_hidden" }
    })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('user content createdAt likesCount parentComment post isEdited')
        .lean();

    // Enrich with user profiles in bulk (Fix N+1 query)
    const userIds = comments.map(c => c.user);
    const userProfiles = await internalServices.getUsersProfiles(userIds);

    const profileMap = new Map(userProfiles.map(p => [(p.id || p._id).toString(), p]));

    const enrichedComments = comments.map(comment => {
        const commentObj = { ...comment };
        const userId = (comment.user?._id || comment.user).toString();
        commentObj.user = profileMap.get(userId) || commentObj.user;
        return commentObj;
    });

    res.status(200).json({
        success: true,
        count: enrichedComments.length,
        data: enrichedComments
    });
});

/**
 * @desc    Get replies for a specific comment
 * @route   GET /api/v1/interactions/comments/replies/:commentId
 * @access  Public
 */
exports.getReplies = asyncHandler(async (req, res, next) => {
    const { commentId } = req.params;

    const replies = await Comment.find({
        parentComment: commentId,
        isDeleted: { $ne: true },
        moderationStatus: { $ne: "flagged_hidden" }
    })
        .sort({ createdAt: 1 })
        .select('user content createdAt likesCount parentComment post isEdited')
        .lean();

    const userIds = replies.map(r => r.user);
    const userProfiles = await internalServices.getUsersProfiles(userIds);

    const profileMap = new Map(userProfiles.map(p => [(p.id || p._id).toString(), p]));

    const enrichedReplies = replies.map(reply => {
        const replyObj = { ...reply };
        const userId = (reply.user?._id || reply.user).toString();
        replyObj.user = profileMap.get(userId) || replyObj.user;
        return replyObj;
    });

    res.status(200).json({
        success: true,
        count: enrichedReplies.length,
        data: enrichedReplies
    });
});

const SavedPost = models.SavedPost();
const HiddenPost = models.HiddenPost();

/**
 * @desc    Save or Unsave a post
 * @route   POST /api/v1/interactions/save
 * @access  Private
 */
exports.savePost = asyncHandler(async (req, res, next) => {
    const { postId } = req.body;
    const userId = req.user.id || req.user._id;

    if (!postId) {
        return res.status(400).json({ success: false, message: "postId is required" });
    }

    const existingSave = await SavedPost.findOne({ user: userId, post: postId }).lean();

    if (existingSave) {
        await SavedPost.deleteOne({ _id: existingSave._id });
        return res.status(200).json({ success: true, message: "Post unsaved", isSaved: false });
    }

    await SavedPost.create({ user: userId, post: postId });
    res.status(200).json({ success: true, message: "Post saved", isSaved: true });
});

/**
 * @desc    Get user's saved posts
 * @route   GET /api/v1/interactions/saved
 * @access  Private
 */
exports.getSavedPosts = asyncHandler(async (req, res, next) => {
    const userId = req.user.id || req.user._id;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    const savedRecords = await SavedPost.find({ user: userId })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('post')
        .lean();

    const postIds = savedRecords.map(record => record.post);

    res.status(200).json({
        success: true,
        count: savedRecords.length,
        data: { postIds }
    });
});

/**
 * @desc    Get posts liked by a user
 * @route   GET /api/v1/interactions/liked-posts/:userId
 * @access  Public
 */
exports.getLikedPosts = asyncHandler(async (req, res, next) => {
    const { userId } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    const likedRecords = await Like.find({ user: userId, action: "like" })
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('post')
        .lean();

    const postIds = likedRecords.map(record => record.post);
    const posts = await Post.find({
        _id: { $in: postIds },
        status: "published",
        isDeleted: { $ne: true },
        moderationStatus: { $ne: "flagged_hidden" }
    })
        .select('title slug author tags media createdAt likesCount commentsCount content status')
        .lean();
    const postMap = new Map(posts.map(post => [post._id.toString(), post]));

    const orderedPosts = likedRecords
        .map(record => postMap.get(record.post.toString()))
        .filter(Boolean);

    const authorIds = [...new Set(orderedPosts.map(post => post.author.toString()))];
    const profiles = await internalServices.getUsersProfiles(authorIds);
    const profileMap = new Map(profiles.map(profile => [(profile.id || profile._id).toString(), profile]));

    const data = orderedPosts.map(post => {
        const postObj = { ...post };
        postObj.author = profileMap.get(post.author.toString()) || postObj.author;
        postObj.isLiked = true;
        return postObj;
    });

    res.status(200).json({
        success: true,
        count: data.length,
        data
    });
});

/**
 * @desc    Hide a post from feed
 * @route   POST /api/v1/interactions/hide
 * @access  Private
 */
exports.hidePost = asyncHandler(async (req, res, next) => {
    const { postId } = req.body;
    const userId = req.user.id || req.user._id;

    if (!postId) {
        return res.status(400).json({ success: false, message: "postId is required" });
    }

    // Upsert to ignore duplicates without error
    await HiddenPost.updateOne(
        { user: userId, post: postId },
        { user: userId, post: postId },
        { upsert: true }
    );

    res.status(200).json({ success: true, message: "Post hidden" });
});

/**
 * @desc    Like or Dislike a comment
 * @route   POST /api/v1/interactions/comments/like
 * @access  Private
 */
exports.toggleCommentLike = asyncHandler(async (req, res, next) => {
    const { commentId, action } = req.body; // action: 'like', 'unlike', or 'dislike'
    const userId = req.user.id || req.user._id;

    if (!commentId || !["like", "unlike", "dislike"].includes(action)) {
        return res.status(400).json({ success: false, message: "commentId and action (like/unlike/dislike) are required" });
    }

    const comment = await Comment.findById(commentId);
    if (!comment) {
        return res.status(404).json({ success: false, message: "Comment not found" });
    }

    const likeKey = `comment:${commentId}:likes`;
    const userVotedKey = `comment:${commentId}:user:${userId}:voted`;

    const existingVote = await redisClient.get(userVotedKey);

    if (action === "unlike") {
        if (existingVote === "like") {
            await redisClient.decr(likeKey);
            await redisClient.del(userVotedKey);
            const likes = await redisClient.get(likeKey);
            comment.likesCount = parseInt(likes) || 0;
            await comment.save();
        }
        return res.status(200).json({ success: true, message: "like removed", data: { likes: comment.likesCount } });
    }

    if (existingVote === action) {
        // Toggle off
        if (action === "like") await redisClient.decr(likeKey);
        await redisClient.del(userVotedKey);
        const likes = await redisClient.get(likeKey);
        comment.likesCount = Math.max(0, parseInt(likes) || 0);
        await comment.save();
        return res.status(200).json({ success: true, message: `${action} removed`, data: { likes: comment.likesCount } });
    }

    if (existingVote) {
        if (existingVote === "like") await redisClient.decr(likeKey);
    }

    if (action === "like") await redisClient.incr(likeKey);
    await redisClient.set(userVotedKey, action);

    const likes = await redisClient.get(likeKey);

    // We can update the comment document in background or let sync handle it
    comment.likesCount = parseInt(likes) || 0;
    await comment.save();

    res.status(200).json({
        success: true,
        message: `Comment ${action}d`,
        data: { likes: comment.likesCount }
    });
});

/**
 * @desc    Get followers for a user
 * @route   GET /api/v1/interactions/relationships/:userId/followers
 * @access  Public
 */
exports.getFollowers = asyncHandler(async (req, res, next) => {
    const { userId } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip = (page - 1) * limit;

    const relationships = await Relationship.find(acceptedRelationshipFilter("following", userId))
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('follower')
        .lean();

    const followerIds = relationships.map(r => r.follower);
    const profiles = await internalServices.getUsersProfiles(followerIds);

    const currentUserId = req.user?.id || req.user?._id;
    const enrichedProfiles = await attachViewerFollowStatus(profiles, currentUserId);

    res.status(200).json({
        success: true,
        count: enrichedProfiles.length,
        data: enrichedProfiles
    });
});

/**
 * @desc    Get users followed by a user
 * @route   GET /api/v1/interactions/relationships/:userId/following
 * @access  Public
 */
exports.getFollowing = asyncHandler(async (req, res, next) => {
    const { userId } = req.params;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 1000);
    const skip = (page - 1) * limit;

    const relationships = await Relationship.find(acceptedRelationshipFilter("follower", userId))
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('following')
        .lean();

    const followingIds = relationships.map(r => r.following);
    const profiles = await internalServices.getUsersProfiles(followingIds);

    const currentUserId = req.user?.id || req.user?._id;
    const enrichedProfiles = await attachViewerFollowStatus(profiles, currentUserId);

    res.status(200).json({
        success: true,
        count: enrichedProfiles.length,
        data: enrichedProfiles
    });
});

// @route   PUT /api/v1/interactions/comments/:commentId
exports.editComment = asyncHandler(async (req, res) => {
    const userId = (req.user.id || req.user._id).toString();
    const { content } = req.body || {};
    if (!content || !String(content).trim()) {
        return res.status(400).json({ success: false, message: "content is required" });
    }
    const comment = await Comment.findById(req.params.commentId);
    if (!comment || comment.isDeleted) {
        return res.status(404).json({ success: false, message: "Comment not found" });
    }
    if (comment.user.toString() !== userId) {
        return res.status(403).json({ success: false, message: "Not authorized to edit this comment" });
    }
    comment.content = String(content).trim();
    comment.isEdited = true;
    await comment.save();
    res.status(200).json({ success: true, data: comment });
});

// @route   DELETE /api/v1/interactions/comments/:commentId
exports.deleteComment = asyncHandler(async (req, res) => {
    const userId = (req.user.id || req.user._id).toString();
    const comment = await Comment.findById(req.params.commentId);
    if (!comment || comment.isDeleted) {
        return res.status(404).json({ success: false, message: "Comment not found" });
    }
    if (comment.user.toString() !== userId && req.user.role !== "admin") {
        return res.status(403).json({ success: false, message: "Not authorized to delete this comment" });
    }
    comment.isDeleted = true;
    await comment.save();
    await Post.findByIdAndUpdate(comment.post, { $inc: { commentsCount: -1 } }).catch(() => null);
    if (redisClient?.isOpen) {
        await redisClient.decr(`post:${comment.post}:comments`).catch(() => null);
    }
    res.status(200).json({ success: true, message: "Comment deleted" });
});

// @route   POST /api/v1/interactions/block
exports.toggleBlockUser = asyncHandler(async (req, res) => {
    const currentUserId = (req.user.id || req.user._id).toString();
    const { userId: targetId } = req.body || {};
    if (!targetId || targetId.toString() === currentUserId) {
        return res.status(400).json({ success: false, message: "Valid target userId is required" });
    }
    const existing = await Relationship.findOne({ follower: currentUserId, following: targetId, status: "blocked" });
    if (existing) {
        await Relationship.deleteOne({ _id: existing._id });
        return res.status(200).json({ success: true, blocked: false, message: "User unblocked" });
    }
    await Relationship.deleteMany({
        $or: [
            { follower: currentUserId, following: targetId },
            { follower: targetId, following: currentUserId, status: { $in: ["following", "requested"] } }
        ]
    });
    await Relationship.create({ follower: currentUserId, following: targetId, status: "blocked" });
    res.status(200).json({ success: true, blocked: true, message: "User blocked" });
});

// @route   POST /api/v1/interactions/mute
exports.toggleMuteUser = asyncHandler(async (req, res) => {
    const currentUserId = (req.user.id || req.user._id).toString();
    const { userId: targetId } = req.body || {};
    if (!targetId || targetId.toString() === currentUserId) {
        return res.status(400).json({ success: false, message: "Valid target userId is required" });
    }
    const existing = await Relationship.findOne({ follower: currentUserId, following: targetId });
    if (existing) {
        const currentlyMuted = Boolean(existing.muted || existing.status === "muted");
        if (currentlyMuted) {
            if (existing.status === "muted") {
                await Relationship.deleteOne({ _id: existing._id });
            } else {
                existing.muted = false;
                await existing.save();
            }
            return res.status(200).json({ success: true, muted: false, message: "User unmuted" });
        }
        existing.muted = true;
        await existing.save();
        return res.status(200).json({ success: true, muted: true, message: "User muted" });
    }
    await Relationship.create({ follower: currentUserId, following: targetId, status: "muted", muted: true });
    res.status(200).json({ success: true, muted: true, message: "User muted" });
});

// @route   GET /api/v1/interactions/blocked
exports.getBlockedUsers = asyncHandler(async (req, res) => {
    const currentUserId = (req.user.id || req.user._id).toString();
    const rows = await Relationship.find({
        follower: currentUserId,
        $or: [{ status: { $in: ["blocked", "muted"] } }, { muted: true }]
    }).select("following status muted createdAt").lean();

    const targetIds = rows.map(r => r.following?.toString()).filter(Boolean);
    const profiles = targetIds.length > 0
        ? await internalServices.getUsersProfiles(targetIds).catch(() => [])
        : [];
    const profileMap = new Map(
        (Array.isArray(profiles) ? profiles : [])
            .filter(Boolean)
            .map(p => [(p._id || p.id)?.toString(), p])
    );

    res.status(200).json({
        success: true,
        count: rows.length,
        data: rows.map(r => ({
            ...r,
            muted: Boolean(r.muted || r.status === "muted"),
            user: profileMap.get(r.following?.toString()) || null
        }))
    });
});

// @route   POST /api/v1/interactions/report
exports.reportContent = asyncHandler(async (req, res) => {
    const reporter = (req.user.id || req.user._id).toString();
    const { targetType, targetId, reason, details = "" } = req.body || {};
    if (!["post", "comment", "user"].includes(targetType) || !targetId || !reason) {
        return res.status(400).json({ success: false, message: "targetType, targetId, and reason are required" });
    }
    const report = await Report.findOneAndUpdate(
        { reporter, targetType, targetId },
        { reason, details: String(details).slice(0, 500), status: "pending" },
        { upsert: true, new: true, runValidators: true }
    );
    await audit.logAudit({
        userId: reporter,
        action: "CONTENT_REPORTED",
        resource: targetType,
        resourceId: targetId,
        newData: { reason },
        ip: req.ip,
        userAgent: req.get("user-agent"),
        requestId: req.requestId
    });
    res.status(201).json({ success: true, data: report });
});

// @route   GET /api/v1/interactions/admin/reports
// @access  Admin
exports.getAdminReports = asyncHandler(async (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);
    const skip = (page - 1) * limit;
    const filter = {};
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.targetType) filter.targetType = String(req.query.targetType);

    const [reports, total] = await Promise.all([
        Report.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        Report.countDocuments(filter)
    ]);

    res.status(200).json({
        success: true,
        count: reports.length,
        total,
        page,
        pages: Math.ceil(total / limit),
        data: reports
    });
});

// @route   PATCH /api/v1/interactions/admin/reports/:id
// @access  Admin
exports.reviewAdminReport = asyncHandler(async (req, res) => {
    const { status } = req.body || {};
    if (!["reviewed", "dismissed", "action_taken"].includes(status)) {
        return res.status(400).json({ success: false, message: "status must be reviewed, dismissed, or action_taken" });
    }
    const actorId = req.user._id || req.user.id;
    const report = await Report.findByIdAndUpdate(
        req.params.id,
        { status, reviewedBy: actorId },
        { new: true }
    );
    if (!report) {
        return res.status(404).json({ success: false, message: "Report not found" });
    }
    if (status === "action_taken") {
        if (report.targetType === "post") {
            await Post.findByIdAndUpdate(report.targetId, { moderationStatus: "flagged_hidden" }).catch(() => null);
            await MessageBus.publish("zuvo_tasks", { type: "SEARCH_INDEX", postId: report.targetId }).catch(() => null);
        } else if (report.targetType === "comment") {
            await Comment.findByIdAndUpdate(report.targetId, { moderationStatus: "flagged_hidden", isDeleted: true }).catch(() => null);
        }
    }
    await audit.logAudit({
        userId: actorId,
        action: "ADMIN_REPORT_REVIEW",
        resource: "Report",
        resourceId: report._id,
        newData: { status, targetType: report.targetType, targetId: report.targetId },
        ip: req.ip,
        userAgent: req.get("user-agent"),
        requestId: req.requestId
    });
    res.status(200).json({ success: true, data: report });
});

/**
 * @desc    Toggle skill endorsement for an Individual Contributor profile
 * @route   POST /api/v1/interactions/endorse
 * @access  Private
 */
exports.endorseSkill = asyncHandler(async (req, res) => {
    const endorserUserId = (req.user._id || req.user.id).toString();
    const { targetUserId, skill } = req.body || {};

    if (!targetUserId || !skill || !String(skill).trim()) {
        return res.status(400).json({ success: false, message: "targetUserId and skill are required" });
    }
    if (String(targetUserId) === endorserUserId) {
        return res.status(400).json({ success: false, message: "Cannot endorse your own skill" });
    }

    const blocked = await Relationship.exists({
        status: "blocked",
        $or: [
            { follower: endorserUserId, following: targetUserId },
            { follower: targetUserId, following: endorserUserId }
        ]
    });
    if (blocked) {
        return res.status(403).json({ success: false, message: "Cannot endorse skills of blocked user" });
    }

    const normalizedSkill = String(skill).trim().toLowerCase().slice(0, 50);
    const displaySkill = String(skill).trim().slice(0, 50);

    const existing = await SkillEndorsement.findOne({ targetUserId, endorserUserId, skill: normalizedSkill });
    let endorsed = false;

    if (existing) {
        await SkillEndorsement.deleteOne({ _id: existing._id });
        endorsed = false;
    } else {
        await SkillEndorsement.create({ targetUserId, endorserUserId, skill: normalizedSkill });
        endorsed = true;
    }

    const totalCount = await SkillEndorsement.countDocuments({ targetUserId, skill: normalizedSkill });
    const targetUser = await User.findById(targetUserId);
    if (targetUser) {
        const skills = Array.isArray(targetUser.professionalProfile?.skills)
            ? targetUser.professionalProfile.skills
            : [];
        const match = skills.find((s) => String(s.name || "").toLowerCase() === normalizedSkill);
        if (match) {
            match.endorsementsCount = totalCount;
        } else if (endorsed) {
            skills.push({ name: displaySkill, endorsementsCount: totalCount });
        }
        targetUser.professionalProfile = {
            ...(targetUser.professionalProfile || {}),
            skills
        };
        await targetUser.save({ validateBeforeSave: false });
    }

    res.status(200).json({
        success: true,
        data: { skill: normalizedSkill, endorsed, endorsementsCount: totalCount }
    });
});

/**
 * @desc    Get skill endorsements for a user
 * @route   GET /api/v1/interactions/endorsements/:userId
 * @access  Public
 */
exports.getSkillEndorsements = asyncHandler(async (req, res) => {
    const viewerId = (req.user?._id || req.user?.id || "").toString();
    const targetUserId = String(req.params.userId);
    const records = await SkillEndorsement.find({ targetUserId }).sort({ createdAt: -1 }).lean();

    const endorserIds = [...new Set(records.map((r) => r.endorserUserId.toString()))];
    const profiles = endorserIds.length > 0 ? await internalServices.getUsersProfiles(endorserIds) : [];
    const profileMap = new Map((profiles || []).filter(Boolean).map((p) => [(p.id || p._id).toString(), p]));

    const grouped = new Map();
    for (const r of records) {
        if (!grouped.has(r.skill)) {
            grouped.set(r.skill, { skill: r.skill, count: 0, viewerEndorsed: false, endorsers: [] });
        }
        const entry = grouped.get(r.skill);
        entry.count += 1;
        if (viewerId && r.endorserUserId.toString() === viewerId) entry.viewerEndorsed = true;
        if (entry.endorsers.length < 5) {
            const p = profileMap.get(r.endorserUserId.toString());
            if (p) entry.endorsers.push(p);
        }
    }

    res.status(200).json({ success: true, data: Array.from(grouped.values()) });
});

/**
 * @desc    Create or update written recommendation for a user
 * @route   POST /api/v1/interactions/recommendations
 * @access  Private
 */
exports.createRecommendation = asyncHandler(async (req, res) => {
    const authorId = (req.user._id || req.user.id).toString();
    const { recipientId, relationship = "Colleague", content } = req.body || {};

    if (!recipientId || !content || String(content).trim().length < 10) {
        return res.status(400).json({ success: false, message: "recipientId and content (min 10 chars) are required" });
    }
    if (String(recipientId) === authorId) {
        return res.status(400).json({ success: false, message: "Cannot recommend yourself" });
    }

    const blocked = await Relationship.exists({
        status: "blocked",
        $or: [
            { follower: authorId, following: recipientId },
            { follower: recipientId, following: authorId }
        ]
    });
    if (blocked) {
        return res.status(403).json({ success: false, message: "Cannot recommend blocked user" });
    }

    const rec = await Recommendation.findOneAndUpdate(
        { recipientId, authorId },
        { relationship: String(relationship || "Colleague").trim().slice(0, 80), content: String(content).trim().slice(0, 1000) },
        { upsert: true, new: true, runValidators: true }
    );

    res.status(201).json({ success: true, data: rec });
});

/**
 * @desc    Get written recommendations for a user
 * @route   GET /api/v1/interactions/recommendations/:userId
 * @access  Public
 */
exports.getRecommendations = asyncHandler(async (req, res) => {
    const recipientId = String(req.params.userId);
    const recs = await Recommendation.find({ recipientId }).sort({ createdAt: -1 }).lean();
    const authorIds = [...new Set(recs.map((r) => r.authorId.toString()))];
    const profiles = authorIds.length > 0 ? await internalServices.getUsersProfiles(authorIds) : [];
    const profileMap = new Map((profiles || []).filter(Boolean).map((p) => [(p.id || p._id).toString(), p]));

    res.status(200).json({
        success: true,
        data: recs.map((r) => ({ ...r, author: profileMap.get(r.authorId.toString()) || null }))
    });
});

/**
 * @desc    Delete own written recommendation
 * @route   DELETE /api/v1/interactions/recommendations/:id
 * @access  Private
 */
exports.deleteRecommendation = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const rec = await Recommendation.findById(req.params.id);
    if (!rec) {
        return res.status(404).json({ success: false, message: "Recommendation not found" });
    }
    if (rec.authorId.toString() !== actorId && rec.recipientId.toString() !== actorId) {
        return res.status(403).json({ success: false, message: "Not authorized to remove this recommendation" });
    }
    await Recommendation.deleteOne({ _id: rec._id });
    res.status(200).json({ success: true, message: "Recommendation deleted" });
});
