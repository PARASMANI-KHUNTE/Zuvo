const { asyncHandler, models, internalServices, redisClient, chatThemes } = require("@zuvo/shared");
const Conversation = models.Conversation();
const Message = models.Message();
const Relationship = models.Relationship();
const Note = models.Note();

function computeExpiresAt(ephemeralMode) {
    const now = Date.now();
    if (ephemeralMode === "24h") return new Date(now + 24 * 60 * 60 * 1000);
    if (ephemeralMode === "7d") return new Date(now + 7 * 24 * 60 * 60 * 1000);
    if (ephemeralMode === "after_read") return new Date(now + 6 * 60 * 60 * 1000);
    return null;
}

function sanitizeMessageForViewer(msg, viewerId) {
    if (!msg?.viewOnce) return msg;
    const viewed = Array.isArray(msg.viewedBy) && msg.viewedBy.some((id) => String(id) === String(viewerId));
    return {
        ...msg,
        consumed: viewed,
        attachments: (msg.attachments || []).map((a) => ({ ...a, url: "" })),
        content: viewed ? "Opened view-once media" : "View-once media",
    };
}

/**
 * @desc    Get user's conversations
 * @route   GET /api/v1/chat/conversations
 */
exports.getConversations = asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    const conversations = await Conversation.find({
        participants: { $in: [req.user.id || req.user._id] }
    })
        .populate('lastMessage')
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('participants lastMessage isGroup groupName groupAdmin theme ephemeralMode contextType contextRefId updatedAt createdAt')
        .lean();

    // Batched participant profile lookup
    const allParticipantIds = [...new Set(
        conversations.flatMap(c => (c.participants || []).map(p => p.toString()))
    )];
    const profileMap = new Map();
    if (allParticipantIds.length > 0) {
        const fetched = await internalServices.getUsersProfiles(allParticipantIds).catch(() => []);
        const list = Array.isArray(fetched) ? fetched : Object.values(fetched || {});
        for (const u of list) {
            const uid = (u?._id || u?.id || "").toString();
            if (uid) profileMap.set(uid, u);
        }
    }
    const currentViewerId = req.user.id || req.user._id;
    const conversationsWithParticipants = conversations.map(conv => ({
        ...conv,
        lastMessage: conv.lastMessage ? sanitizeMessageForViewer(conv.lastMessage, currentViewerId) : conv.lastMessage,
        participants: (conv.participants || []).map(pId =>
            profileMap.get(pId.toString()) || { _id: pId, name: "Unknown User", username: "unknown" }
        )
    }));

    res.status(200).json({ success: true, page: page, data: conversationsWithParticipants });
});

/**
 * @desc    Get message history for a conversation
 * @route   GET /api/v1/chat/messages/:conversationId
 * FIX D1: Added pagination — oldest-first with page/limit
 */
exports.getMessages = asyncHandler(async (req, res) => {
    const currentUserId = req.user.id || req.user._id;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip = (page - 1) * limit;
    const conversationId = req.params.conversationId;

    const conversation = await Conversation.findById(conversationId).select("participants").lean();
    if (!conversation) {
        return res.status(404).json({ success: false, message: "Conversation not found" });
    }

    const isParticipant = conversation.participants.some(
        participantId => participantId.toString() === currentUserId.toString()
    );
    if (!isParticipant) {
        return res.status(403).json({ success: false, message: "Not authorized to access this conversation" });
    }

    const now = new Date();
    const messageFilter = {
        conversationId,
        $or: [
            { expiresAt: null },
            { expiresAt: { $exists: false } },
            { expiresAt: { $gt: now } },
        ],
    };
    const total = await Message.countDocuments(messageFilter);

    const messages = await Message.find(messageFilter)
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .select('sender content attachments messageType replyToMessageId replyPreview reactions voiceMeta systemEvent callMeta metadata viewOnce viewedBy expiresAt createdAt conversationId')
        .lean();

    // Batched sender profile lookup
    const senderIds = [...new Set(messages.map(m => m.sender?.toString()).filter(Boolean))];
    const senderMap = new Map();
    if (senderIds.length > 0) {
        const fetched = await internalServices.getUsersProfiles(senderIds).catch(() => []);
        const list = Array.isArray(fetched) ? fetched : Object.values(fetched || {});
        for (const u of list) {
            const uid = (u?._id || u?.id || "").toString();
            if (uid) senderMap.set(uid, u);
        }
    }
    const messagesWithSenders = messages.map(msg => sanitizeMessageForViewer({
        ...msg,
        sender: senderMap.get(msg.sender?.toString()) || { _id: msg.sender, name: "Unknown User", username: "unknown" }
    }, currentUserId));

    res.status(200).json({
        success: true,
        total,
        page,
        pages: Math.ceil(total / limit),
        data: messagesWithSenders
    });
});

/**
 * @desc    Create a group chat
 * @route   POST /api/v1/chat/groups
 */
exports.createGroup = asyncHandler(async (req, res) => {
    const { name, participants } = req.body || {};
    const actorId = (req.user.id || req.user._id).toString();
    const cleanIds = Array.isArray(participants)
        ? [...new Set(participants.map(String).filter(id => /^[0-9a-fA-F]{24}$/.test(id) && id !== actorId))]
        : [];

    if (!name || !String(name).trim() || cleanIds.length < 2) {
        return res.status(400).json({ success: false, message: "Group name and at least 2 valid participants are required" });
    }

    const blockExists = await Relationship.exists({
        status: "blocked",
        $or: [
            { follower: actorId, following: { $in: cleanIds } },
            { follower: { $in: cleanIds }, following: actorId }
        ]
    });
    if (blockExists) {
        return res.status(403).json({ success: false, message: "Cannot add blocked users to a group" });
    }

    const conversation = await Conversation.create({
        participants: [...cleanIds, actorId],
        isGroup: true,
        groupName: String(name).trim(),
        groupAdmin: actorId
    });

    res.status(201).json({ success: true, data: conversation });
});

/**
 * @desc    Find or create a 1-on-1 conversation
 * @route   GET /api/v1/chat/conversation/user/:userId
 */
exports.getOrCreateConversation = asyncHandler(async (req, res) => {
    const recipientId = req.params.userId;
    const currentUserId = (req.user.id || req.user._id).toString();

    if (!/^[0-9a-fA-F]{24}$/.test(String(recipientId))) {
        return res.status(400).json({ success: false, message: "Invalid recipient id" });
    }

    if (recipientId.toString() === currentUserId) {
        return res.status(400).json({ success: false, message: "Cannot start a conversation with yourself" });
    }

    const blockExists = await Relationship.exists({
        status: "blocked",
        $or: [
            { follower: currentUserId, following: recipientId },
            { follower: recipientId, following: currentUserId }
        ]
    });
    if (blockExists) {
        return res.status(403).json({ success: false, message: "Messaging is blocked between these users" });
    }

    // Verify recipient exists
    const recipientProfile = await internalServices.getUserProfile(recipientId);
    if (!recipientProfile || recipientProfile.isFallback || recipientProfile.name === "Unknown User") {
        return res.status(404).json({ success: false, message: "Recipient not found" });
    }

    let conversation = await Conversation.findOne({
        isGroup: false,
        participants: { $all: [currentUserId, recipientId] }
    }).select('participants isGroup groupName groupAdmin theme ephemeralMode createdAt updatedAt').lean();

    if (!conversation) {
        conversation = (await Conversation.create({
            participants: [currentUserId, recipientId],
            isGroup: false
        })).toObject();
    }

    // Enrich participants via batch lookup
    const convObj = { ...conversation };
    const fetched = await internalServices.getUsersProfiles(convObj.participants.map(String)).catch(() => []);
    const list = Array.isArray(fetched) ? fetched : [];
    const profileMap = new Map(list.map(u => [(u._id || u.id).toString(), u]));
    convObj.participants = convObj.participants.map(pId => profileMap.get(pId.toString()) || { _id: pId, name: "Unknown User" });

    res.status(200).json({ success: true, data: convObj });
});

/**
 * @desc    Send a message (HTTP fallback / File shares)
 * @route   POST /api/v1/chat/message
 */
exports.sendMessage = asyncHandler(async (req, res) => {
    const { conversationId, content, attachments, recipientId, messageType, replyToMessageId, voiceMeta, viewOnce } = req.body;
    const currentUserId = req.user.id || req.user._id;

    if (!content && (!attachments || attachments.length === 0)) {
        return res.status(400).json({ success: false, message: "Message must have content or attachments" });
    }

    let targetConversationId = conversationId;

    // If no conversationId, check for 1-to-1 or create it
    if (!targetConversationId && recipientId) {
        let conversation = await Conversation.findOne({
            isGroup: false,
            participants: { $all: [currentUserId, recipientId] }
        }).select('_id').lean();

        if (!conversation) {
            conversation = await Conversation.create({
                participants: [currentUserId, recipientId],
                isGroup: false
            });
        }
        targetConversationId = conversation._id;
    }

    if (!targetConversationId) {
        return res.status(400).json({ success: false, message: "conversationId or recipientId is required" });
    }

    const conversation = await Conversation.findById(targetConversationId).select("participants ephemeralMode").lean();
    if (!conversation) {
        return res.status(404).json({ success: false, message: "Conversation not found" });
    }
    const isParticipant = conversation.participants.some(
        participantId => participantId.toString() === currentUserId.toString()
    );
    if (!isParticipant) {
        return res.status(403).json({ success: false, message: "Not authorized to send messages in this conversation" });
    }

    const otherParticipants = conversation.participants.filter(p => p.toString() !== currentUserId.toString());
    if (otherParticipants.length > 0) {
        const blockExists = await Relationship.exists({
            status: "blocked",
            $or: [
                { follower: currentUserId, following: { $in: otherParticipants } },
                { follower: { $in: otherParticipants }, following: currentUserId }
            ]
        });
        if (blockExists) {
            return res.status(403).json({ success: false, message: "Messaging is blocked between these users" });
        }
    }

    let resolvedReplyPreview;
    let validReplyId = null;
    if (replyToMessageId && /^[0-9a-fA-F]{24}$/.test(String(replyToMessageId))) {
        const quoted = await Message.findOne({ _id: replyToMessageId, conversationId: targetConversationId })
            .select("content messageType sender")
            .lean();
        if (quoted) {
            validReplyId = quoted._id;
            const quotedProfile = await internalServices.getUserProfile(quoted.sender).catch(() => null);
            resolvedReplyPreview = {
                content: quoted.content || (quoted.messageType === "voice" ? "Voice note" : "Attachment"),
                senderName: quotedProfile?.name || quotedProfile?.username || "User",
                messageType: quoted.messageType || "text",
            };
        }
    }

    const allowedType = ["text", "media", "voice"].includes(messageType)
        ? messageType
        : Array.isArray(attachments) && attachments.some(a => a?.fileType === "audio")
          ? "voice"
          : Array.isArray(attachments) && attachments.length > 0 && !content
            ? "media"
            : "text";

    const cleanVoiceMeta =
        voiceMeta && typeof voiceMeta === "object"
            ? {
                  durationSec: Math.max(0, Number(voiceMeta.durationSec) || 0),
                  waveform: Array.isArray(voiceMeta.waveform)
                      ? voiceMeta.waveform.slice(0, 40).map((n) => Math.max(0, Math.min(1, Number(n) || 0)))
                      : [],
              }
            : undefined;

    const expiresAt = computeExpiresAt(conversation.ephemeralMode);

    const message = await Message.create({
        conversationId: targetConversationId,
        sender: currentUserId,
        messageType: allowedType,
        content,
        attachments,
        viewOnce: Boolean(viewOnce),
        ...(expiresAt ? { expiresAt } : {}),
        ...(validReplyId ? { replyToMessageId: validReplyId, replyPreview: resolvedReplyPreview } : {}),
        ...(cleanVoiceMeta ? { voiceMeta: cleanVoiceMeta } : {}),
    });

    await Conversation.findByIdAndUpdate(targetConversationId, {
        lastMessage: message._id
    });

    const senderProfile = await internalServices.getUserProfile(currentUserId).catch(() => null);
    const enrichedMessage = {
        ...message.toObject(),
        sender: senderProfile && !senderProfile.isFallback ? senderProfile : { _id: currentUserId }
    };

    if (redisClient?.isOpen) {
        redisClient.publish("chat_messages", JSON.stringify(enrichedMessage)).catch(() => null);
    }

    res.status(201).json({ success: true, data: enrichedMessage });
});

// @route   GET /api/v1/chat/messages/:conversationId/smart-replies
// @access  Private
exports.getSmartReplies = asyncHandler(async (req, res) => {
    const currentUserId = req.user._id || req.user.id;
    const { conversationId } = req.params;

    const conversation = await Conversation.findById(conversationId).select("participants").lean();
    if (!conversation) {
        return res.status(404).json({ success: false, message: "Conversation not found" });
    }
    const isParticipant = conversation.participants.some(p => p.toString() === currentUserId.toString());
    if (!isParticipant) {
        return res.status(403).json({ success: false, message: "Not authorized for this conversation" });
    }

    const recent = await Message.find({ conversationId })
        .sort({ createdAt: -1 })
        .limit(5)
        .select("content")
        .lean();

    const texts = recent.reverse().map(m => m.content).filter(Boolean);
    const fallback = { replies: ["Got it!", "Thanks!", "Sounds good!"], isFallback: true };
    const result = await internalServices.callAiMl(
        "/internal/ai/chat-replies",
        { messages: texts },
        fallback,
        req.requestId
    );
    res.status(200).json({ success: true, data: result });
});

/**
 * @desc    Get built-in chat theme presets
 * @route   GET /api/v1/chat/themes
 */
exports.getChatThemes = asyncHandler(async (_req, res) => {
    res.status(200).json({
        success: true,
        data: Object.values(chatThemes.CHAT_THEME_PRESETS),
    });
});

/**
 * @desc    Update per-conversation theme & broadcast synced system notice
 * @route   PUT /api/v1/chat/conversations/:conversationId/theme
 */
exports.updateConversationTheme = asyncHandler(async (req, res) => {
    const currentUserId = (req.user.id || req.user._id).toString();
    const { conversationId } = req.params;

    if (!/^[0-9a-fA-F]{24}$/.test(String(conversationId))) {
        return res.status(400).json({ success: false, message: "Invalid conversation id" });
    }

    const conversation = await Conversation.findById(conversationId).select("participants theme").lean();
    if (!conversation) {
        return res.status(404).json({ success: false, message: "Conversation not found" });
    }

    const isParticipant = (conversation.participants || []).some(
        (p) => p.toString() === currentUserId
    );
    if (!isParticipant) {
        return res.status(403).json({ success: false, message: "Not authorized to update theme for this conversation" });
    }

    const nextTheme = chatThemes.normalizeChatTheme(req.body || {}, currentUserId);
    await Conversation.findByIdAndUpdate(conversationId, { theme: nextTheme });

    const actorProfile = await internalServices.getUserProfile(currentUserId).catch(() => null);
    const actorLabel = actorProfile?.username ? `@${actorProfile.username}` : actorProfile?.name || "Someone";

    const systemMessage = await Message.create({
        conversationId,
        sender: currentUserId,
        messageType: "system",
        content: `${actorLabel} changed the chat theme to ${nextTheme.name}`,
        systemEvent: {
            type: "theme_changed",
            presetId: nextTheme.presetId,
            themeName: nextTheme.name,
        },
    });

    await Conversation.findByIdAndUpdate(conversationId, { lastMessage: systemMessage._id });

    const enrichedSystem = {
        ...systemMessage.toObject(),
        sender: actorProfile && !actorProfile.isFallback ? actorProfile : { _id: currentUserId },
    };

    if (redisClient?.isOpen) {
        redisClient
            .publish("chat_theme_updated", JSON.stringify({ conversationId, theme: nextTheme, updatedBy: currentUserId }))
            .catch(() => null);
        redisClient.publish("chat_messages", JSON.stringify(enrichedSystem)).catch(() => null);
    }

    res.status(200).json({
        success: true,
        data: {
            conversationId,
            theme: nextTheme,
            systemMessage: enrichedSystem,
        },
    });
});

/**
 * @desc    Toggle an emoji reaction on a chat message
 * @route   POST /api/v1/chat/messages/:messageId/react
 */
exports.reactToMessage = asyncHandler(async (req, res) => {
    const currentUserId = (req.user.id || req.user._id).toString();
    const { messageId } = req.params;
    const rawEmoji = typeof req.body?.emoji === "string" ? req.body.emoji.trim() : "";

    if (!/^[0-9a-fA-F]{24}$/.test(String(messageId))) {
        return res.status(400).json({ success: false, message: "Invalid message id" });
    }
    if (!rawEmoji || rawEmoji.length > 16) {
        return res.status(400).json({ success: false, message: "Valid reaction emoji is required" });
    }

    const message = await Message.findById(messageId).select("conversationId reactions");
    if (!message) {
        return res.status(404).json({ success: false, message: "Message not found" });
    }

    const conversation = await Conversation.findById(message.conversationId).select("participants").lean();
    if (!conversation) {
        return res.status(404).json({ success: false, message: "Conversation not found" });
    }

    const isParticipant = (conversation.participants || []).some(
        (p) => p.toString() === currentUserId
    );
    if (!isParticipant) {
        return res.status(403).json({ success: false, message: "Not authorized to react in this conversation" });
    }

    const existingReactions = Array.isArray(message.reactions) ? message.reactions : [];
    const existingMine = existingReactions.find((r) => String(r.userId) === currentUserId);
    let updatedReactions = existingReactions.filter((r) => String(r.userId) !== currentUserId);

    if (!existingMine || existingMine.emoji !== rawEmoji) {
        updatedReactions.push({
            emoji: rawEmoji,
            userId: currentUserId,
            createdAt: new Date(),
        });
    }

    message.reactions = updatedReactions;
    await message.save();

    const conversationId = message.conversationId.toString();
    const payload = {
        conversationId,
        messageId: message._id.toString(),
        reactions: updatedReactions,
        userId: currentUserId,
        emoji: rawEmoji,
    };

    if (redisClient?.isOpen) {
        redisClient.publish("chat_reaction", JSON.stringify(payload)).catch(() => null);
    }

    res.status(200).json({
        success: true,
        data: payload,
    });
});

// @route   GET /api/v1/chat/notes
exports.getNotes = asyncHandler(async (req, res) => {
    const viewerId = (req.user.id || req.user._id).toString();
    const rels = await Relationship.find({
        $or: [{ follower: viewerId }, { following: viewerId }],
    })
        .select("follower following status muted")
        .lean();

    const blockedSet = new Set();
    const allowedAuthors = new Set([viewerId]);
    for (const r of rels || []) {
        const f = r.follower.toString();
        const t = r.following.toString();
        if (r.status === "blocked") {
            blockedSet.add(f === viewerId ? t : f);
        } else if (f === viewerId && r.muted) {
            blockedSet.add(t);
        } else if (f === viewerId && r.status === "following") {
            allowedAuthors.add(t);
        }
    }

    const activeAuthorIds = [...allowedAuthors].filter((id) => !blockedSet.has(id));
    const notes = await Note.find({
        author: { $in: activeAuthorIds },
        expiresAt: { $gt: new Date() },
    })
        .sort({ updatedAt: -1 })
        .lean();

    const authorIds = [...new Set(notes.map((n) => n.author.toString()))];
    const profiles = authorIds.length > 0 ? await internalServices.getUsersProfiles(authorIds).catch(() => []) : [];
    const profileMap = new Map((Array.isArray(profiles) ? profiles : []).map((u) => [(u._id || u.id || "").toString(), u]));

    res.status(200).json({
        success: true,
        data: notes.map((n) => ({
            ...n,
            author: profileMap.get(n.author.toString()) || { _id: n.author },
            isOwn: n.author.toString() === viewerId,
        })),
    });
});

// @route   POST /api/v1/chat/notes
exports.upsertNote = asyncHandler(async (req, res) => {
    const actorId = (req.user.id || req.user._id).toString();
    const content = String(req.body?.content || "").trim();
    if (!content || content.length > 60) {
        return res.status(400).json({ success: false, message: "Note must be between 1 and 60 characters" });
    }
    const musicTitle = String(req.body?.musicTitle || "").trim().slice(0, 60);
    const audience = req.body?.audience === "close_friends" ? "close_friends" : "followers";
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const note = await Note.findOneAndUpdate(
        { author: actorId },
        { author: actorId, content, musicTitle, audience, expiresAt },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();

    const profile = await internalServices.getUserProfile(actorId).catch(() => null);
    res.status(200).json({
        success: true,
        data: {
            ...note,
            author: profile && !profile.isFallback ? profile : { _id: actorId },
            isOwn: true,
        },
    });
});

// @route   DELETE /api/v1/chat/notes
exports.deleteNote = asyncHandler(async (req, res) => {
    const actorId = (req.user.id || req.user._id).toString();
    await Note.deleteOne({ author: actorId });
    res.status(200).json({ success: true, data: {} });
});

// @route   PUT /api/v1/chat/conversations/:conversationId/ephemeral
exports.updateEphemeralMode = asyncHandler(async (req, res) => {
    const actorId = (req.user.id || req.user._id).toString();
    const { conversationId } = req.params;
    const mode = req.body?.ephemeralMode;
    if (!["off", "after_read", "24h", "7d"].includes(mode)) {
        return res.status(400).json({ success: false, message: "Invalid ephemeralMode" });
    }

    const conv = await Conversation.findById(conversationId).select("participants").lean();
    if (!conv) return res.status(404).json({ success: false, message: "Conversation not found" });
    if (!(conv.participants || []).some((p) => p.toString() === actorId)) {
        return res.status(403).json({ success: false, message: "Not authorized" });
    }

    await Conversation.findByIdAndUpdate(conversationId, { ephemeralMode: mode });
    const profile = await internalServices.getUserProfile(actorId).catch(() => null);
    const label = profile?.username ? `@${profile.username}` : profile?.name || "Someone";
    const noticeText =
        mode === "off"
            ? `${label} turned off disappearing messages`
            : `${label} turned on disappearing messages (${mode.replace("_", " ")})`;

    const systemMessage = await Message.create({
        conversationId,
        sender: actorId,
        messageType: "system",
        content: noticeText,
        systemEvent: { type: "ephemeral_mode", ephemeralMode: mode },
    });
    await Conversation.findByIdAndUpdate(conversationId, { lastMessage: systemMessage._id });
    if (redisClient?.isOpen) {
        redisClient.publish("chat_messages", JSON.stringify(systemMessage.toObject())).catch(() => null);
    }

    res.status(200).json({ success: true, data: { conversationId, ephemeralMode: mode, systemMessage } });
});

// @route   POST /api/v1/chat/messages/:messageId/view-once
exports.consumeViewOnce = asyncHandler(async (req, res) => {
    const viewerId = (req.user.id || req.user._id).toString();
    const { messageId } = req.params;
    if (!/^[0-9a-fA-F]{24}$/.test(String(messageId))) {
        return res.status(400).json({ success: false, message: "Invalid message id" });
    }

    const existing = await Message.findById(messageId).select("conversationId viewOnce viewedBy attachments content").lean();
    if (!existing) return res.status(404).json({ success: false, message: "Message not found" });
    if (!existing.viewOnce) {
        return res.status(400).json({ success: false, message: "Message is not view-once" });
    }

    const conv = await Conversation.findById(existing.conversationId).select("participants").lean();
    if (!conv || !(conv.participants || []).some((p) => p.toString() === viewerId)) {
        return res.status(403).json({ success: false, message: "Not authorized" });
    }

    const updated = await Message.findOneAndUpdate(
        { _id: messageId, viewOnce: true, viewedBy: { $ne: viewerId } },
        { $addToSet: { viewedBy: viewerId } },
        { new: true }
    )
        .select("conversationId attachments content viewedBy")
        .lean();

    if (!updated) {
        return res.status(410).json({ success: false, message: "View-once media already opened" });
    }

    if (redisClient?.isOpen) {
        redisClient
            .publish("chat_view_once_opened", JSON.stringify({ conversationId: existing.conversationId.toString(), messageId, viewedBy: updated.viewedBy }))
            .catch(() => null);
    }

    res.status(200).json({
        success: true,
        data: {
            messageId,
            attachments: existing.attachments || [],
            content: existing.content || "",
            consumed: true,
        },
    });
});

// @route   POST /api/v1/chat/conversations/:conversationId/screenshot
exports.reportScreenshot = asyncHandler(async (req, res) => {
    const actorId = (req.user.id || req.user._id).toString();
    const { conversationId } = req.params;
    const conv = await Conversation.findById(conversationId).select("participants ephemeralMode").lean();
    if (!conv) return res.status(404).json({ success: false, message: "Conversation not found" });
    if (!(conv.participants || []).some((p) => p.toString() === actorId)) {
        return res.status(403).json({ success: false, message: "Not authorized" });
    }

    const profile = await internalServices.getUserProfile(actorId).catch(() => null);
    const label = profile?.username ? `@${profile.username}` : profile?.name || "Someone";
    const sysMsg = await Message.create({
        conversationId,
        sender: actorId,
        messageType: "system",
        content: `${label} took a screenshot of the chat!`,
        systemEvent: { type: "screenshot_alert", userId: actorId },
    });

    const msgObj = sysMsg.toObject ? sysMsg.toObject() : sysMsg;
    if (redisClient?.isOpen) {
        redisClient.publish("chat_messages", JSON.stringify(msgObj)).catch(() => null);
        redisClient.publish("chat_screenshot_alert", JSON.stringify({ conversationId, userId: actorId })).catch(() => null);
    }

    res.status(201).json({ success: true, data: msgObj });
});
