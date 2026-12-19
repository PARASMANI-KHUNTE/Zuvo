const http = require("http");
const express = require("express");
const helmet = require("helmet");
const compression = require("compression");
const { Server } = require("socket.io");
const { createAdapter } = require("@socket.io/redis-adapter");
const jwt = require("jsonwebtoken");
const dotenv = require("dotenv");
const { ObjectId } = require("mongodb");

dotenv.config();
process.env.SERVICE_NAME = "realtime-service";

const { redisClient, logger, connectRedis, MessageBus, initTracing, metrics, requestTrace, faultInjection, errorHandler, HealthCheck } = require("@zuvo/shared");

initTracing("realtime-service");

const app = express();
app.use(helmet());
app.use(requestTrace);
app.use(metrics.metricsMiddleware("realtime-service"));
app.use(faultInjection);
const httpServer = http.createServer(app);

// Standard health endpoints
metrics.mountMetrics(app);
app.get("/health", async (req, res) => {
    res.status(200).json(await HealthCheck.getHealth());
});

app.get("/ready", async (req, res) => {
    const ready = await HealthCheck.getReady();
    res.status(ready.status === "UP" ? 200 : 503).json(ready);
});

const { models, authenticate, connectDB: dbConnect, internalServices } = require("@zuvo/shared");
const { canJoinConversation } = require("./src/chatMembership");
const {
    parsePagination,
    buildPaginationMeta,
    serializeNotification,
    getUserId,
    isValidObjectId
} = require("./src/notifications");
const Notification = models.Notification();
const User = models.User();
const Conversation = models.Conversation();
const Relationship = models.Relationship();
const LiveStream = models.LiveStream();
const DEFAULT_NOTIFICATION_PREFERENCES = {
    email: true,
    push: true,
    in_app: true,
    dm: true
};

app.use(compression());
app.use(express.json());

/**
 * @desc Get current user's notification preferences
 * @route GET /api/v1/notifications/preferences
 */
app.get("/api/v1/notifications/preferences", authenticate, async (req, res) => {
    try {
        const user = await User.findById(req.user._id || req.user.id).select("notificationPreferences").lean();
        const preferences = {
            ...DEFAULT_NOTIFICATION_PREFERENCES,
            ...(user?.notificationPreferences?.toObject?.() || user?.notificationPreferences || {})
        };
        res.status(200).json({ success: true, data: preferences });
    } catch (err) {
        res.status(500).json({ success: false, message: "Server Error" });
    }
});

/**
 * @desc Update current user's notification preferences
 * @route PUT /api/v1/notifications/preferences
 */
app.put("/api/v1/notifications/preferences", authenticate, async (req, res) => {
    try {
        const updates = {};
        for (const key of Object.keys(DEFAULT_NOTIFICATION_PREFERENCES)) {
            if (typeof req.body[key] === "boolean") {
                updates[`notificationPreferences.${key}`] = req.body[key];
            }
        }

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ success: false, message: "No valid preferences provided" });
        }

        const user = await User.findByIdAndUpdate(
            req.user._id || req.user.id,
            { $set: updates },
            { new: true }
        ).select("notificationPreferences");

        res.status(200).json({
            success: true,
            data: {
                ...DEFAULT_NOTIFICATION_PREFERENCES,
                ...(user?.notificationPreferences?.toObject?.() || user?.notificationPreferences || {})
            }
        });
    } catch (err) {
        res.status(500).json({ success: false, message: "Server Error" });
    }
});

/**
 * @desc Get user's notifications (paginated, newest first)
 * @route GET /api/v1/notifications?page=1&limit=20
 */
app.get("/api/v1/notifications", authenticate, async (req, res) => {
    try {
        const userId = getUserId(req);
        if (!userId) {
            return res.status(401).json({ success: false, message: "Not authorized to access this route" });
        }

        const { page, limit, skip } = parsePagination(req.query);
        const filter = { userId };

        const [notifications, total, unreadCount] = await Promise.all([
            Notification.find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .select("type read data createdAt userId targetId actorId notificationType actor content targetImage")
                .lean(),
            Notification.countDocuments(filter),
            Notification.countDocuments({ userId, read: false })
        ]);

        const data = notifications.map(serializeNotification);

        res.status(200).json({
            success: true,
            data,
            pagination: buildPaginationMeta({ total, page, limit, count: data.length }),
            unreadCount
        });
    } catch (err) {
        logger.error("Failed to fetch notifications", err);
        res.status(500).json({ success: false, message: "Server Error" });
    }
});

/**
 * @desc Get the current user's unread notification count
 * @route GET /api/v1/notifications/unread-count
 */
app.get("/api/v1/notifications/unread-count", authenticate, async (req, res) => {
    try {
        const userId = getUserId(req);
        const unreadCount = await Notification.countDocuments({ userId, read: false });
        res.status(200).json({ success: true, unreadCount });
    } catch (err) {
        logger.error("Failed to count unread notifications", err);
        res.status(500).json({ success: false, message: "Server Error" });
    }
});

/**
 * @desc Mark a single notification as read
 * @route PATCH /api/v1/notifications/:id/read (PUT kept for backwards compatibility)
 */
const markNotificationRead = async (req, res) => {
    try {
        const userId = getUserId(req);

        if (!isValidObjectId(req.params.id)) {
            return res.status(400).json({ success: false, message: "Invalid notification id" });
        }

        const notification = await Notification.findOneAndUpdate(
            { _id: req.params.id, userId },
            { read: true },
            { new: true }
        );

        if (!notification) {
            return res.status(404).json({ success: false, message: "Notification not found" });
        }

        const unreadCount = await emitUnreadCount(userId);
        res.status(200).json({ success: true, unreadCount });
    } catch (err) {
        logger.error("Failed to mark notification as read", err);
        res.status(500).json({ success: false, message: "Server Error" });
    }
};

app.patch("/api/v1/notifications/:id/read", authenticate, markNotificationRead);
app.put("/api/v1/notifications/:id/read", authenticate, markNotificationRead);

/**
 * @desc Mark all notifications as read
 * @route PATCH /api/v1/notifications/read-all (PUT kept for backwards compatibility)
 */
const markAllNotificationsRead = async (req, res) => {
    try {
        const userId = getUserId(req);
        const result = await Notification.updateMany(
            { userId, read: false },
            { read: true }
        );

        const unreadCount = await emitUnreadCount(userId);
        res.status(200).json({
            success: true,
            message: "All notifications marked as read",
            updated: result.modifiedCount,
            unreadCount
        });
    } catch (err) {
        logger.error("Failed to mark all notifications as read", err);
        res.status(500).json({ success: false, message: "Server Error" });
    }
};

app.patch("/api/v1/notifications/read-all", authenticate, markAllNotificationsRead);
app.put("/api/v1/notifications/read-all", authenticate, markAllNotificationsRead);
app.use(errorHandler);

const io = new Server(httpServer, {
    cors: {
        origin: process.env.CORS_ORIGIN || "http://localhost:3000",
        methods: ["GET", "POST", "PATCH"]
    },
    maxHttpBufferSize: 1e6 // 1 MB max message size (fix E3)
});

/**
 * Push the current unread count to every socket connected for this user.
 * Called on connect (so reconnecting clients catch up) and after read changes.
 */
async function emitUnreadCount(userId) {
    if (!userId) return 0;

    const unreadCount = await Notification.countDocuments({ userId, read: false });

    if (typeof io !== "undefined" && io) {
        io.to(`user:${userId}`).emit("notification_count", { count: unreadCount, unreadCount });
    }

    return unreadCount;
}

// ============================================================
// FIX E1 (Critical): JWT-based WebSocket Authentication
// ============================================================
io.use((socket, next) => {
    try {
        // Accept token from handshake auth OR query param (for legacy clients)
        const token = socket.handshake.auth?.token || socket.handshake.query?.token;

        if (!token) {
            logger.warn(`WebSocket connection rejected — no token provided`);
            return next(new Error("Authentication required"));
        }

        const secret = process.env.ACCESS_TOKEN_SECRET || process.env.JWT_SECRET;
        const decoded = jwt.verify(token, secret);

        // Attach verified user identity to socket
        socket.userId = decoded.id || decoded._id;
        socket.userRole = decoded.role;

        logger.info(`WebSocket authenticated for user ${decoded._id}`);
        next();
    } catch (err) {
        logger.warn(`WebSocket authentication failed: ${err.message}`);
        next(new Error("Invalid or expired token"));
    }
});

const startServer = async () => {
    await dbConnect();
    await connectRedis();

    // Pub/Sub for scalability
    const pubClient = redisClient.duplicate();
    const subClient = redisClient.duplicate();
    await Promise.all([pubClient.connect(), subClient.connect()]);

    io.adapter(createAdapter(pubClient, subClient));

    io.on("connection", (socket) => {
        const userId = socket.userId; // Now comes from verified JWT, not query param

        socket.join(`user:${userId}`);
        logger.info(`User ${userId} connected to WebSocket`);

        // Reconnecting clients have missed push events while offline. Send the
        // authoritative unread count so badges stay correct after a reconnect.
        emitUnreadCount(userId).catch(err => {
            logger.warn(`Failed to send unread notification count for user ${userId}: ${err.message}`);
        });

        // Chat Room Events — verify conversation membership before granting access
        const denyChatAccess = (conversationId) => {
            logger.warn(`User ${userId} denied access to conversation ${conversationId}`);
            socket.emit("error", { message: "Not authorized to access this conversation" });
        };

        socket.on("chat:join", async (conversationId) => {
            try {
                if (!(await canJoinConversation(Conversation, conversationId, userId))) {
                    return denyChatAccess(conversationId);
                }

                socket.join(`room:${conversationId}`);
                logger.info(`User ${userId} joined room ${conversationId}`);
            } catch (err) {
                logger.error(`Error joining chat room for user ${userId}`, err);
                socket.emit("error", { message: "Failed to join conversation" });
            }
        });

        socket.on("chat:leave", (conversationId) => {
            if (typeof conversationId !== "string" || !conversationId) return;
            socket.leave(`room:${conversationId}`);
            logger.info(`User ${userId} left room ${conversationId}`);
        });

        socket.on("chat:message", async (data) => {
            try {
                if (!data || typeof data !== "object") {
                    return socket.emit("error", { message: "Invalid message payload" });
                }
                const { conversationId, content, attachments, tempId, messageType, replyToMessageId, replyPreview, voiceMeta, viewOnce } = data;
                const cleanContent = typeof content === "string" ? content.trim() : "";
                const cleanAttachments = Array.isArray(attachments) ? attachments : [];
                if (!cleanContent && cleanAttachments.length === 0) {
                    return socket.emit("error", { message: "Message must have content or attachments" });
                }

                if (!(await canJoinConversation(Conversation, conversationId, userId))) {
                    return denyChatAccess(conversationId);
                }

                const convDoc = await Conversation.findById(conversationId).select("participants ephemeralMode").lean();
                const otherParticipants = (convDoc?.participants || []).filter(p => p.toString() !== userId.toString());
                if (otherParticipants.length > 0) {
                    const blockExists = await Relationship.exists({
                        status: "blocked",
                        $or: [
                            { follower: userId, following: { $in: otherParticipants } },
                            { follower: { $in: otherParticipants }, following: userId }
                        ]
                    });
                    if (blockExists) {
                        return socket.emit("error", { message: "Messaging is blocked between these users" });
                    }
                }

                const senderProfile = await User.findById(userId).select("name username avatar").lean().catch(() => null);
                const messageId = new ObjectId().toString();
                const allowedType = ["text", "media", "voice"].includes(messageType)
                    ? messageType
                    : cleanAttachments.some(a => a?.fileType === "audio")
                      ? "voice"
                      : cleanAttachments.length > 0 && !cleanContent
                        ? "media"
                        : "text";
                const validReplyId =
                    replyToMessageId && /^[0-9a-fA-F]{24}$/.test(String(replyToMessageId))
                        ? String(replyToMessageId)
                        : null;
                const cleanReplyPreview =
                    validReplyId && replyPreview && typeof replyPreview === "object"
                        ? {
                              content: String(replyPreview.content || "").slice(0, 200),
                              senderName: String(replyPreview.senderName || "User").slice(0, 80),
                              messageType: String(replyPreview.messageType || "text").slice(0, 20),
                          }
                        : undefined;
                const cleanVoiceMeta =
                    voiceMeta && typeof voiceMeta === "object"
                        ? {
                              durationSec: Math.max(0, Number(voiceMeta.durationSec) || 0),
                              waveform: Array.isArray(voiceMeta.waveform)
                                  ? voiceMeta.waveform.slice(0, 40).map((n) => Math.max(0, Math.min(1, Number(n) || 0)))
                                  : [],
                          }
                        : undefined;

                const msgExpiresAt = convDoc?.ephemeralMode === "24h"
                    ? new Date(Date.now() + 86400 * 1000).toISOString()
                    : convDoc?.ephemeralMode === "7d"
                      ? new Date(Date.now() + 7 * 86400 * 1000).toISOString()
                      : convDoc?.ephemeralMode === "after_read"
                        ? new Date(Date.now() + 6 * 3600 * 1000).toISOString()
                        : null;

                const messageData = {
                    _id: messageId,
                    ...(tempId ? { tempId: String(tempId) } : {}),
                    conversationId,
                    sender: senderProfile ? { _id: senderProfile._id, id: senderProfile._id, name: senderProfile.name, username: senderProfile.username, avatar: senderProfile.avatar } : userId,
                    messageType: allowedType,
                    content: cleanContent,
                    attachments: cleanAttachments,
                    viewOnce: Boolean(viewOnce),
                    ...(msgExpiresAt ? { expiresAt: msgExpiresAt } : {}),
                    ...(validReplyId ? { replyToMessageId: validReplyId, replyPreview: cleanReplyPreview } : {}),
                    ...(cleanVoiceMeta ? { voiceMeta: cleanVoiceMeta } : {}),
                    reactions: [],
                    createdAt: new Date().toISOString()
                };

                // 1. Emit to room for immediate feedback (redact view-once payloads so clients must consume via API)
                const broadcastData = messageData.viewOnce
                    ? {
                          ...messageData,
                          consumed: false,
                          content: "View-once media",
                          attachments: (messageData.attachments || []).map((a) => ({ ...a, url: "" })),
                      }
                    : messageData;
                io.to(`room:${conversationId}`).emit("chat:message", broadcastData);

                // 2. Publish to MessageBus for persistence (Worker stores raw sender ObjectId)
                await MessageBus.publish("zuvo_tasks", {
                    type: "SAVE_CHAT_MESSAGE",
                    _id: messageId,
                    conversationId,
                    sender: userId,
                    messageType: allowedType,
                    content: cleanContent,
                    attachments: cleanAttachments,
                    viewOnce: Boolean(viewOnce),
                    ...(msgExpiresAt ? { expiresAt: msgExpiresAt } : {}),
                    ...(validReplyId ? { replyToMessageId: validReplyId, replyPreview: cleanReplyPreview } : {}),
                    ...(cleanVoiceMeta ? { voiceMeta: cleanVoiceMeta } : {}),
                    createdAt: messageData.createdAt
                });
            } catch (err) {
                logger.error(`Error processing chat:message from user ${userId}`, err);
                socket.emit("error", { message: "Failed to send message" });
            }
        });

        socket.on("chat:typing", (data) => {
            try {
                if (!data || typeof data !== "object") return;
                const { conversationId, isTyping } = data;
                if (typeof conversationId !== "string" || !conversationId) return;
                // Only broadcast to rooms this socket was authorized to join.
                if (!socket.rooms.has(`room:${conversationId}`)) return;

                socket.to(`room:${conversationId}`).emit("chat:typing", {
                    conversationId,
                    userId,
                    isTyping: Boolean(isTyping)
                });
            } catch (err) {
                logger.warn(`Invalid chat:typing payload from ${userId}: ${err.message}`);
            }
        });

        socket.on("disconnect", async (reason) => {
            logger.info(`User ${userId} disconnected: ${reason}`);
            if (socket.data?.joinedStreams instanceof Set && socket.data.joinedStreams.size > 0) {
                const toLeave = [...socket.data.joinedStreams];
                socket.data.joinedStreams.clear();
                for (const sId of toLeave) {
                    const updated = await LiveStream.findOneAndUpdate(
                        { _id: sId, viewerCount: { $gt: 0 } },
                        { $inc: { viewerCount: -1 } },
                        { returnDocument: "after" }
                    ).select("viewerCount").lean().catch(() => null);
                    if (updated) {
                        io.to(`stream:${sId}`).emit("stream:viewers", { streamId: sId, viewerCount: updated.viewerCount });
                    }
                }
            }
        });

        // Calling & Live Stream Socket Signaling (#143, #144)
        socket.on("call:signal", async (data) => {
            if (!data || typeof data !== "object") return;
            const { targetUserId, conversationId, signalType, callId } = data;
            if (!targetUserId || !conversationId || !ObjectId.isValid(String(conversationId)) || !ObjectId.isValid(String(targetUserId))) return;
            try {
                const conv = await Conversation.findById(conversationId).select("participants").lean();
                if (!conv) return;
                const participants = (conv.participants || []).map((p) => p.toString());
                if (!participants.includes(userId.toString()) || !participants.includes(String(targetUserId))) return;
                if (await Relationship.exists({ status: "blocked", $or: [{ follower: userId, following: targetUserId }, { follower: targetUserId, following: userId }] })) {
                    return;
                }
                io.to(`user:${targetUserId}`).emit("call:signal", {
                    fromUserId: userId,
                    conversationId,
                    signalType,
                    callId,
                });
            } catch {
                // ignore invalid signaling attempts
            }
        });

        socket.on("stream:join", async (streamId) => {
            if (typeof streamId !== "string" || !ObjectId.isValid(streamId)) return;
            if (!(socket.data.joinedStreams instanceof Set)) socket.data.joinedStreams = new Set();
            socket.join(`stream:${streamId}`);
            if (socket.data.joinedStreams.has(streamId)) return;
            socket.data.joinedStreams.add(streamId);
            try {
                const updated = await LiveStream.findByIdAndUpdate(
                    streamId,
                    { $inc: { viewerCount: 1 } },
                    { returnDocument: "after" }
                ).select("viewerCount peakViewers").lean();
                if (updated) {
                    if ((updated.viewerCount || 0) > (updated.peakViewers || 0)) {
                        await LiveStream.findByIdAndUpdate(streamId, { peakViewers: updated.viewerCount }).catch(() => null);
                    }
                    io.to(`stream:${streamId}`).emit("stream:viewers", { streamId, viewerCount: updated.viewerCount });
                }
            } catch {
                // ignore counter race
            }
        });

        socket.on("stream:leave", async (streamId) => {
            if (typeof streamId !== "string" || !ObjectId.isValid(streamId)) return;
            socket.leave(`stream:${streamId}`);
            if (!(socket.data.joinedStreams instanceof Set) || !socket.data.joinedStreams.delete(streamId)) return;
            try {
                const updated = await LiveStream.findOneAndUpdate(
                    { _id: streamId, viewerCount: { $gt: 0 } },
                    { $inc: { viewerCount: -1 } },
                    { returnDocument: "after" }
                ).select("viewerCount").lean();
                if (updated) {
                    io.to(`stream:${streamId}`).emit("stream:viewers", { streamId, viewerCount: updated.viewerCount });
                }
            } catch {
                // ignore
            }
        });

        socket.on("stream:comment", async (data) => {
            if (!data || typeof data !== "object") return;
            const { streamId, text } = data;
            const cleanText = typeof text === "string" ? text.trim().slice(0, 300) : "";
            if (!streamId || !cleanText) return;
            try {
                const stream = await LiveStream.findById(streamId).select("slowModeSec").lean();
                if (!stream) return;
                if (stream.slowModeSec > 0 && redisClient?.isOpen) {
                    const coolKey = `stream:slow:${streamId}:${userId}`;
                    const exists = await redisClient.get(coolKey).catch(() => null);
                    if (exists) {
                        return socket.emit("error", { message: `Slow mode enabled (${stream.slowModeSec}s)` });
                    }
                    await redisClient.set(coolKey, "1", { EX: stream.slowModeSec }).catch(() => null);
                }
                const sender = await User.findById(userId).select("name username avatar").lean();
                io.to(`stream:${streamId}`).emit("stream:comment", {
                    id: new ObjectId().toString(),
                    streamId,
                    userId,
                    username: sender?.username || "viewer",
                    name: sender?.name || "Viewer",
                    avatar: sender?.avatar || "",
                    text: cleanText,
                    createdAt: new Date().toISOString(),
                });
            } catch {
                // ignore transient error
            }
        });

        socket.on("stream:heart", async (data) => {
            const streamId = typeof data === "string" ? data : data?.streamId;
            if (!streamId || !ObjectId.isValid(String(streamId))) return;
            const nowMs = Date.now();
            if (socket.data.lastHeartMs && nowMs - socket.data.lastHeartMs < 200) return;
            socket.data.lastHeartMs = nowMs;
            const updated = await LiveStream.findByIdAndUpdate(
                streamId,
                { $inc: { heartsCount: 1 } },
                { returnDocument: "after" }
            ).select("heartsCount").lean().catch(() => null);
            io.to(`stream:${streamId}`).emit("stream:heart", {
                streamId,
                heartsCount: updated?.heartsCount || 1,
                fromUserId: userId,
            });
        });

        socket.on("stream:pin_comment", async (data) => {
            if (!data || typeof data !== "object") return;
            const { streamId, comment } = data;
            if (!streamId || !comment) return;
            const stream = await LiveStream.findById(streamId).select("hostId").lean().catch(() => null);
            if (!stream || stream.hostId.toString() !== userId.toString()) return;
            await LiveStream.findByIdAndUpdate(streamId, { pinnedComment: comment }).catch(() => null);
            io.to(`stream:${streamId}`).emit("stream:pin_comment", { streamId, comment });
        });
    });

    // Listen for events from other services via Redis
    const internalSub = redisClient.duplicate();
    await internalSub.connect();

    await internalSub.subscribe("notifications", (message) => {
        try {
            const data = JSON.parse(message);
            // data = { userId, type, content }
            const normalizedType = (data.type || data.notificationType || "system").toUpperCase();
            data.type = normalizedType;
            data.notificationType = normalizedType;

            logger.info(`Relaying notification to user ${data.userId} via Socket.io: ${normalizedType}`);
            io.to(`user:${data.userId}`).emit("notification", data);

            // Keep the client badge in sync with persisted unread state.
            emitUnreadCount(data.userId).catch(err => {
                logger.warn(`Failed to update unread count for user ${data.userId}: ${err.message}`);
            });
        } catch (err) {
            logger.error("Failed to parse notification message", err);
        }
    });

    await internalSub.subscribe("chat_messages", (raw) => {
        try {
            const msg = JSON.parse(raw);
            if (msg?.conversationId) {
                io.to(`room:${msg.conversationId}`).emit("chat:message", msg);
            }
        } catch (err) {
            logger.error("Failed to parse chat_messages pubsub payload", err);
        }
    });

    await internalSub.subscribe("chat_theme_updated", (raw) => {
        try {
            const payload = JSON.parse(raw);
            if (payload?.conversationId) {
                io.to(`room:${payload.conversationId}`).emit("chat:theme_updated", payload);
            }
        } catch (err) {
            logger.error("Failed to parse chat_theme_updated pubsub payload", err);
        }
    });

    await internalSub.subscribe("chat_reaction", (raw) => {
        try {
            const payload = JSON.parse(raw);
            if (payload?.conversationId) {
                io.to(`room:${payload.conversationId}`).emit("chat:reaction", payload);
            }
        } catch (err) {
            logger.error("Failed to parse chat_reaction pubsub payload", err);
        }
    });

    await internalSub.subscribe("chat_view_once_opened", (raw) => {
        try {
            const payload = JSON.parse(raw);
            if (payload?.conversationId) {
                io.to(`room:${payload.conversationId}`).emit("chat:view_once_opened", payload);
            }
        } catch (err) {
            logger.error("Failed to parse chat_view_once_opened pubsub payload", err);
        }
    });

    await internalSub.subscribe("chat_screenshot_alert", (raw) => {
        try {
            const payload = JSON.parse(raw);
            if (payload?.conversationId) {
                io.to(`room:${payload.conversationId}`).emit("chat:screenshot_alert", payload);
            }
        } catch (err) {
            logger.error("Failed to parse chat_screenshot_alert pubsub payload", err);
        }
    });

    await internalSub.subscribe("call_events", (raw) => {
        try {
            const payload = JSON.parse(raw);
            const recipients = Array.isArray(payload?.recipientIds) ? payload.recipientIds : [];
            for (const rid of recipients) {
                io.to(`user:${rid}`).emit(payload.event || "call:event", payload);
            }
        } catch (err) {
            logger.error("Failed to parse call_events pubsub payload", err);
        }
    });

    await internalSub.subscribe("space_events", (raw) => {
        try {
            const payload = JSON.parse(raw);
            if (payload?.spaceId) {
                const { token, ...publicPayload } = payload;
                io.to(`stream:${payload.spaceId}`).emit(payload.event || "space:event", publicPayload);
                // Deliver sensitive LiveKit publisher tokens ONLY to the promoted user's private room
                if (token && payload.targetUserId) {
                    io.to(`user:${payload.targetUserId}`).emit(payload.event || "space:event", payload);
                }
            }
        } catch (err) {
            logger.error("Failed to parse space_events pubsub payload", err);
        }
    });

    await internalSub.subscribe("stream_events", (raw) => {
        try {
            const payload = JSON.parse(raw);
            if (payload?.streamId) {
                const { token, ...publicPayload } = payload;
                io.to(`stream:${payload.streamId}`).emit(payload.event || "stream:event", publicPayload);
                // Deliver sensitive LiveKit publisher tokens ONLY to the approved user's private room
                if (token && payload.userId) {
                    io.to(`user:${payload.userId}`).emit(payload.event || "stream:event", payload);
                }
            }
        } catch (err) {
            logger.error("Failed to parse stream_events pubsub payload", err);
        }
    });

    const PORT = process.env.PORT || 8004;
    httpServer.listen(PORT, () => {
        logger.info(`Real-time service is running on port ${PORT}`);
    });
};

startServer().catch(err => {
    logger.error("Failed to start Real-time service", err);
    process.exit(1);
});
