const { asyncHandler, models, internalServices, redisClient, chatThemes } = require("@zuvo/shared");
const Conversation = models.Conversation();
const Message = models.Message();
const Relationship = models.Relationship();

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
        .select('participants lastMessage isGroup groupName groupAdmin theme updatedAt createdAt')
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
    const conversationsWithParticipants = conversations.map(conv => ({
        ...conv,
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

    const total = await Message.countDocuments({ conversationId });

    const messages = await Message.find({
        conversationId
    })
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit)
        .select('sender content attachments messageType replyToMessageId replyPreview reactions voiceMeta systemEvent createdAt conversationId')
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
    const messagesWithSenders = messages.map(msg => ({
        ...msg,
        sender: senderMap.get(msg.sender?.toString()) || { _id: msg.sender, name: "Unknown User", username: "unknown" }
    }));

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
    }).select('participants isGroup groupName groupAdmin theme createdAt updatedAt').lean();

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
    const { conversationId, content, attachments, recipientId, messageType, replyToMessageId, voiceMeta } = req.body;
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

    const conversation = await Conversation.findById(targetConversationId).select("participants").lean();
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

    const message = await Message.create({
        conversationId: targetConversationId,
        sender: currentUserId,
        messageType: allowedType,
        content,
        attachments,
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
