const { asyncHandler, models, internalServices, redisClient } = require("@zuvo/shared");

const Story = models.Story();
const StoryView = models.StoryView();
const StoryHighlight = models.StoryHighlight();
const Relationship = models.Relationship();
const Conversation = models.Conversation();
const Message = models.Message();

// POST /api/v1/stories
exports.createStory = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const { media, caption = "", backgroundColor = "#18181B", privacy = "followers", stickers = [] } = req.body || {};

    const cleanMedia = {
        url: String(media?.url || "").trim(),
        type: ["image", "video", "text"].includes(media?.type) ? media.type : media?.url ? "image" : "text",
        publicId: String(media?.publicId || "").trim(),
    };

    if (cleanMedia.type !== "text" && !cleanMedia.url && !String(caption).trim()) {
        return res.status(400).json({ success: false, message: "Story requires media or caption text" });
    }

    const cleanPrivacy = ["public", "followers", "close_friends"].includes(privacy) ? privacy : "followers";
    const cleanStickers = Array.isArray(stickers)
        ? stickers
              .filter((s) => s && ["mention", "poll", "link", "location"].includes(s.kind) && String(s.label || "").trim())
              .slice(0, 5)
              .map((s) => ({
                  kind: s.kind,
                  label: String(s.label).trim().slice(0, 80),
                  value: String(s.value || "").trim().slice(0, 200),
              }))
        : [];

    const story = await Story.create({
        author: actorId,
        media: cleanMedia,
        caption: String(caption || "").trim().slice(0, 280),
        backgroundColor: String(backgroundColor || "#18181B").slice(0, 32),
        privacy: cleanPrivacy,
        stickers: cleanStickers,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    if (redisClient?.isOpen) {
        redisClient.set(`story:author:${actorId}`, story._id.toString(), { EX: 86400 }).catch(() => null);
    }

    const profile = await internalServices.getUserProfile(actorId).catch(() => null);
    res.status(201).json({
        success: true,
        data: {
            ...story.toObject(),
            author: profile && !profile.isFallback ? profile : { _id: actorId },
        },
    });
});

// GET /api/v1/stories/feed
exports.getStoryFeed = asyncHandler(async (req, res) => {
    const viewerId = (req.user._id || req.user.id).toString();
    const now = new Date();

    const rels = await Relationship.find({
        $or: [{ follower: viewerId }, { following: viewerId }],
    })
        .select("follower following status muted")
        .lean();

    const blockedSet = new Set();
    const followingSet = new Set([viewerId]);
    for (const r of rels || []) {
        const fId = r.follower.toString();
        const tId = r.following.toString();
        if (r.status === "blocked") {
            blockedSet.add(fId === viewerId ? tId : fId);
        } else if (fId === viewerId && r.muted) {
            blockedSet.add(tId);
        } else if (fId === viewerId && r.status === "following") {
            followingSet.add(tId);
        }
    }

    const activeStories = await Story.find({
        expiresAt: { $gt: now },
        author: { $nin: [...blockedSet] },
    })
        .sort({ createdAt: 1 })
        .lean();

    const visible = (activeStories || []).filter((s) => {
        const authId = s.author.toString();
        if (authId === viewerId) return true;
        if (s.privacy === "public") return true;
        return followingSet.has(authId);
    });

    let seenSet = new Set();
    if (redisClient?.isOpen) {
        const members = await redisClient.sMembers(`story:seen:${viewerId}`).catch(() => []);
        seenSet = new Set(members);
    }
    if (visible.length > 0) {
        const dbViews = await StoryView.find({
            viewerId,
            storyId: { $in: visible.map((s) => s._id) },
        })
            .select("storyId")
            .lean();
        for (const v of dbViews || []) seenSet.add(v.storyId.toString());
    }

    const authorIds = [...new Set(visible.map((s) => s.author.toString()))];
    const profiles = authorIds.length > 0 ? await internalServices.getUsersProfiles(authorIds).catch(() => []) : [];
    const profileMap = new Map(
        (Array.isArray(profiles) ? profiles : []).map((u) => [(u._id || u.id || "").toString(), u])
    );

    const ringMap = new Map();
    for (const s of visible) {
        const authId = s.author.toString();
        const isSeen = seenSet.has(s._id.toString());
        if (!ringMap.has(authId)) {
            ringMap.set(authId, {
                author: profileMap.get(authId) || { _id: authId, name: "User", username: "user" },
                stories: [],
                hasUnseen: false,
                isOwn: authId === viewerId,
            });
        }
        const entry = ringMap.get(authId);
        entry.stories.push({ ...s, seen: isSeen });
        if (!isSeen) entry.hasUnseen = true;
    }

    const rings = [...ringMap.values()].sort((a, b) => {
        if (a.isOwn !== b.isOwn) return a.isOwn ? -1 : 1;
        if (a.hasUnseen !== b.hasUnseen) return a.hasUnseen ? -1 : 1;
        return 0;
    });

    res.status(200).json({ success: true, data: rings });
});

// POST /api/v1/stories/:id/view
exports.viewStory = asyncHandler(async (req, res) => {
    const viewerId = (req.user._id || req.user.id).toString();
    const storyId = req.params.id;
    if (!/^[0-9a-fA-F]{24}$/.test(String(storyId))) {
        return res.status(400).json({ success: false, message: "Invalid story id" });
    }

    const story = await Story.findOne({ _id: storyId, expiresAt: { $gt: new Date() } }).select("author").lean();
    if (!story) {
        return res.status(404).json({ success: false, message: "Story not found or expired" });
    }

    const blocked = await Relationship.exists({
        status: "blocked",
        $or: [
            { follower: viewerId, following: story.author },
            { follower: story.author, following: viewerId },
        ],
    });
    if (blocked) {
        return res.status(403).json({ success: false, message: "Access denied" });
    }

    const upsertRes = await StoryView.updateOne(
        { storyId, viewerId },
        { $setOnInsert: { storyId, viewerId, viewedAt: new Date() } },
        { upsert: true }
    );
    if (upsertRes?.upsertedCount > 0) {
        await Story.findByIdAndUpdate(storyId, { $inc: { viewsCount: 1 } });
    }

    if (redisClient?.isOpen) {
        redisClient.sAdd(`story:seen:${viewerId}`, storyId).catch(() => null);
        redisClient.expire(`story:seen:${viewerId}`, 172800).catch(() => null);
    }

    res.status(200).json({ success: true, data: { storyId, seen: true } });
});

// GET /api/v1/stories/:id/viewers
exports.getStoryViewers = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const story = await Story.findById(req.params.id).select("author viewsCount reactions").lean();
    if (!story) {
        return res.status(404).json({ success: false, message: "Story not found" });
    }
    if (story.author.toString() !== actorId && req.user.role !== "admin") {
        return res.status(403).json({ success: false, message: "Only the story author can view viewers" });
    }

    const views = await StoryView.find({ storyId: story._id }).sort({ viewedAt: -1 }).limit(100).lean();
    const viewerIds = views.map((v) => v.viewerId.toString());
    const profiles = viewerIds.length > 0 ? await internalServices.getUsersProfiles(viewerIds).catch(() => []) : [];
    const profileMap = new Map((Array.isArray(profiles) ? profiles : []).map((u) => [(u._id || u.id || "").toString(), u]));

    res.status(200).json({
        success: true,
        data: {
            viewsCount: story.viewsCount,
            viewers: views.map((v) => ({
                ...(profileMap.get(v.viewerId.toString()) || { _id: v.viewerId }),
                viewedAt: v.viewedAt,
            })),
            reactions: story.reactions || [],
        },
    });
});

// POST /api/v1/stories/:id/react
exports.reactStory = asyncHandler(async (req, res) => {
    const viewerId = (req.user._id || req.user.id).toString();
    const emoji = String(req.body?.emoji || "").trim();
    if (!emoji || emoji.length > 16) {
        return res.status(400).json({ success: false, message: "Valid reaction emoji required" });
    }

    const story = await Story.findOne({ _id: req.params.id, expiresAt: { $gt: new Date() } }).select("reactions");
    if (!story) {
        return res.status(404).json({ success: false, message: "Story not found" });
    }

    story.reactions = (story.reactions || []).filter((r) => r.userId.toString() !== viewerId);
    story.reactions.push({ emoji, userId: viewerId, createdAt: new Date() });
    await story.save();

    res.status(200).json({ success: true, data: { storyId: story._id, reactions: story.reactions } });
});

// POST /api/v1/stories/:id/reply -> Sends DM message referencing the story
exports.replyToStory = asyncHandler(async (req, res) => {
    const senderId = (req.user._id || req.user.id).toString();
    const content = String(req.body?.content || "").trim();
    if (!content) {
        return res.status(400).json({ success: false, message: "Reply content is required" });
    }

    const story = await Story.findOne({ _id: req.params.id, expiresAt: { $gt: new Date() } })
        .select("author caption media")
        .lean();
    if (!story) {
        return res.status(404).json({ success: false, message: "Story not found or expired" });
    }

    const recipientId = story.author.toString();
    if (recipientId === senderId) {
        return res.status(400).json({ success: false, message: "Cannot reply to your own story" });
    }

    const blocked = await Relationship.exists({
        status: "blocked",
        $or: [
            { follower: senderId, following: recipientId },
            { follower: recipientId, following: senderId },
        ],
    });
    if (blocked) {
        return res.status(403).json({ success: false, message: "Messaging is blocked between these users" });
    }

    let conversation = await Conversation.findOne({
        isGroup: false,
        participants: { $all: [senderId, recipientId] },
    }).select("_id").lean();

    if (!conversation) {
        conversation = await Conversation.create({
            participants: [senderId, recipientId],
            isGroup: false,
        });
    }

    const message = await Message.create({
        conversationId: conversation._id,
        sender: senderId,
        messageType: "text",
        content,
        attachments: story.media?.url ? [{ url: story.media.url, publicId: story.media.publicId, fileType: story.media.type === "video" ? "video" : "image" }] : [],
        systemEvent: {
            type: "story_reply",
            storyId: story._id.toString(),
            storyCaption: story.caption || "",
        },
    });

    await Conversation.findByIdAndUpdate(conversation._id, { lastMessage: message._id });

    const senderProfile = await internalServices.getUserProfile(senderId).catch(() => null);
    const enriched = {
        ...message.toObject(),
        sender: senderProfile && !senderProfile.isFallback ? senderProfile : { _id: senderId },
    };

    if (redisClient?.isOpen) {
        redisClient.publish("chat_messages", JSON.stringify(enriched)).catch(() => null);
    }

    res.status(201).json({
        success: true,
        data: { conversationId: conversation._id, message: enriched },
    });
});

// DELETE /api/v1/stories/:id
exports.deleteStory = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const story = await Story.findById(req.params.id).select("author");
    if (!story) {
        return res.status(404).json({ success: false, message: "Story not found" });
    }
    if (story.author.toString() !== actorId && req.user.role !== "admin") {
        return res.status(403).json({ success: false, message: "Not authorized to delete this story" });
    }
    await story.deleteOne();
    res.status(200).json({ success: true, data: {} });
});

// GET /api/v1/stories/highlights/:userId
exports.getHighlights = asyncHandler(async (req, res) => {
    const target = req.params.userId;
    if (!/^[0-9a-fA-F]{24}$/.test(String(target))) {
        return res.status(400).json({ success: false, message: "Invalid user id" });
    }
    const highlights = await StoryHighlight.find({ author: target }).sort({ createdAt: -1 }).lean();
    res.status(200).json({ success: true, data: highlights });
});

// POST /api/v1/stories/highlights
exports.createHighlight = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const title = String(req.body?.title || "").trim().slice(0, 40);
    const storyId = req.body?.storyId;
    if (!title) {
        return res.status(400).json({ success: false, message: "Highlight title is required" });
    }

    let items = [];
    let coverUrl = String(req.body?.coverUrl || "").trim();
    if (storyId && /^[0-9a-fA-F]{24}$/.test(String(storyId))) {
        const story = await Story.findOne({ _id: storyId, author: actorId }).lean();
        if (story) {
            items.push({
                storyId: story._id,
                media: story.media,
                caption: story.caption,
                backgroundColor: story.backgroundColor,
                addedAt: new Date(),
            });
            if (!coverUrl && story.media?.url) coverUrl = story.media.url;
        }
    }

    const highlight = await StoryHighlight.create({
        author: actorId,
        title,
        coverUrl,
        items,
    });
    res.status(201).json({ success: true, data: highlight });
});

// DELETE /api/v1/stories/highlights/:id
exports.deleteHighlight = asyncHandler(async (req, res) => {
    const actorId = (req.user._id || req.user.id).toString();
    const hl = await StoryHighlight.findById(req.params.id).select("author");
    if (!hl) return res.status(404).json({ success: false, message: "Highlight not found" });
    if (hl.author.toString() !== actorId && req.user.role !== "admin") {
        return res.status(403).json({ success: false, message: "Not authorized" });
    }
    await hl.deleteOne();
    res.status(200).json({ success: true, data: {} });
});
