const { asyncHandler, models, internalServices, redisClient } = require("@zuvo/shared");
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
        .select('participants lastMessage isGroup groupName groupAdmin updatedAt createdAt')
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
        .select('sender content attachments createdAt conversationId')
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
    }).select('participants isGroup groupName groupAdmin createdAt updatedAt').lean();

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
    const { conversationId, content, attachments, recipientId } = req.body;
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

    const message = await Message.create({
        conversationId: targetConversationId,
        sender: currentUserId,
        content,
        attachments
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
