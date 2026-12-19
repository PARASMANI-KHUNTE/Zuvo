const { asyncHandler, models, redisClient } = require("@zuvo/shared");
const { getLiveKitConfig, mintLiveKitToken } = require("../utils/livekitToken");

const Conversation = models.Conversation();
const CallSession = models.CallSession();
const Relationship = models.Relationship();
const Message = models.Message();
const LiveStream = models.LiveStream();
const User = models.User();

async function publishRealtime(channel, payload) {
    if (redisClient?.isOpen) {
        await redisClient.publish(channel, JSON.stringify(payload)).catch(() => null);
    }
}

async function checkMutualBlock(userA, otherIds) {
    if (!otherIds || otherIds.length === 0) return false;
    const hit = await Relationship.exists({
        status: "blocked",
        $or: [
            { follower: userA, following: { $in: otherIds } },
            { follower: { $in: otherIds }, following: userA },
        ],
    });
    return Boolean(hit);
}

// @route POST /api/v1/calls/initiate
exports.initiateCall = asyncHandler(async (req, res) => {
    const callerId = (req.user._id || req.user.id).toString();
    const { conversationId, callType = "audio" } = req.body || {};

    if (!conversationId || !/^[0-9a-fA-F]{24}$/.test(String(conversationId))) {
        return res.status(400).json({ success: false, message: "Valid conversationId is required" });
    }

    const conv = await Conversation.findById(conversationId).select("participants isGroup groupName").lean();
    if (!conv) {
        return res.status(404).json({ success: false, message: "Conversation not found" });
    }

    const participantIds = (conv.participants || []).map((p) => p.toString());
    if (!participantIds.includes(callerId)) {
        return res.status(403).json({ success: false, message: "Not a participant of this conversation" });
    }

    const others = participantIds.filter((id) => id !== callerId);
    if (await checkMutualBlock(callerId, others)) {
        return res.status(403).json({ success: false, message: "Calls are blocked between these users" });
    }

    const normalizedType = callType === "video" ? "video" : "audio";
    const roomName = `call_${conversationId}_${Date.now()}`;
    const call = await CallSession.create({
        conversationId,
        initiatorId: callerId,
        participants: participantIds,
        activeParticipantIds: [callerId],
        callType: normalizedType,
        roomName,
        status: "ringing",
        startedAt: new Date(),
    });

    const caller = await User.findById(callerId).select("name username avatar").lean();
    const token = mintLiveKitToken({
        identity: callerId,
        name: caller?.name || caller?.username || "Caller",
        roomName,
        canPublish: true,
        canSubscribe: true,
    });

    const { publicUrl } = getLiveKitConfig();
    await publishRealtime("call_events", {
        event: "call:ringing",
        callId: call._id.toString(),
        conversationId,
        callType: normalizedType,
        roomName,
        caller: caller || { _id: callerId, name: "Zuvo User" },
        recipientIds: others,
    });

    res.status(201).json({
        success: true,
        data: {
            call,
            token,
            livekitUrl: publicUrl,
        },
    });
});

const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;

// @route POST /api/v1/calls/:id/accept
exports.acceptCall = asyncHandler(async (req, res) => {
    if (!OBJECT_ID_RE.test(String(req.params.id || ""))) {
        return res.status(400).json({ success: false, message: "Invalid call ID" });
    }
    const userId = (req.user._id || req.user.id).toString();
    const call = await CallSession.findById(req.params.id);
    if (!call) {
        return res.status(404).json({ success: false, message: "Call session not found" });
    }

    const participantIds = (call.participants || []).map((p) => p.toString());
    if (!participantIds.includes(userId)) {
        return res.status(403).json({ success: false, message: "Not a participant of this call" });
    }

    if (["ended", "declined", "missed"].includes(call.status)) {
        return res.status(410).json({ success: false, message: "Call has already ended" });
    }

    const others = participantIds.filter((id) => id !== userId);
    if (await checkMutualBlock(userId, others)) {
        return res.status(403).json({ success: false, message: "Calls are blocked between these users" });
    }

    if (!call.activeParticipantIds.some((id) => id.toString() === userId)) {
        call.activeParticipantIds.push(userId);
    }
    if (call.status === "ringing") {
        call.status = "active";
        call.startedAt = new Date();
    }
    await call.save();

    const user = await User.findById(userId).select("name username avatar").lean();
    const token = mintLiveKitToken({
        identity: userId,
        name: user?.name || user?.username || "Participant",
        roomName: call.roomName,
        canPublish: true,
        canSubscribe: true,
    });

    await publishRealtime("call_events", {
        event: "call:accepted",
        callId: call._id.toString(),
        conversationId: call.conversationId.toString(),
        userId,
        recipientIds: participantIds,
    });

    res.status(200).json({
        success: true,
        data: {
            call,
            token,
            livekitUrl: getLiveKitConfig().publicUrl,
        },
    });
});

// @route POST /api/v1/calls/:id/end
exports.endCall = asyncHandler(async (req, res) => {
    if (!OBJECT_ID_RE.test(String(req.params.id || ""))) {
        return res.status(400).json({ success: false, message: "Invalid call ID" });
    }
    const userId = (req.user._id || req.user.id).toString();
    const reason = ["ended", "declined", "missed"].includes(req.body?.reason) ? req.body.reason : "ended";

    const call = await CallSession.findById(req.params.id);
    if (!call) {
        return res.status(404).json({ success: false, message: "Call session not found" });
    }

    const participantIds = (call.participants || []).map((p) => p.toString());
    if (!participantIds.includes(userId)) {
        return res.status(403).json({ success: false, message: "Not authorized for this call" });
    }

    const alreadyTerminal = ["ended", "declined", "missed"].includes(call.status);
    if (!alreadyTerminal) {
        const nextStatus = call.status === "ringing" && reason === "ended" ? "missed" : reason;
        call.status = nextStatus;
        call.endedAt = new Date();
        call.durationSec = call.startedAt && call.status === "ended"
            ? Math.max(0, Math.round((call.endedAt.getTime() - call.startedAt.getTime()) / 1000))
            : 0;
        await call.save();

        const callStatusLabel = call.status === "ended" ? "completed" : call.status;
        const summaryText =
            callStatusLabel === "completed"
                ? `${call.callType === "video" ? "Video" : "Voice"} call ended (${call.durationSec}s)`
                : `${call.callType === "video" ? "Video" : "Voice"} call ${callStatusLabel}`;

        const logMessage = await Message.create({
            conversationId: call.conversationId,
            sender: call.initiatorId,
            messageType: "call_log",
            content: summaryText,
            callMeta: {
                callSessionId: call._id,
                callType: call.callType,
                callStatus: callStatusLabel,
                durationSec: call.durationSec,
            },
        });

        await publishRealtime("chat_messages", logMessage.toObject ? logMessage.toObject() : logMessage);
        await publishRealtime("call_events", {
            event: "call:ended",
            callId: call._id.toString(),
            conversationId: call.conversationId.toString(),
            status: call.status,
            durationSec: call.durationSec,
            recipientIds: participantIds,
        });
    }

    res.status(200).json({ success: true, data: call });
});

// ======================== AUDIO SPACES ========================

// @route GET /api/v1/spaces
exports.listSpaces = asyncHandler(async (req, res) => {
    const spaces = await LiveStream.find({ kind: "audio_space", status: "live" })
        .sort({ viewerCount: -1, createdAt: -1 })
        .limit(30)
        .lean();

    const hostIds = [...new Set(spaces.map((s) => s.hostId.toString()))];
    const hosts = hostIds.length ? await User.find({ _id: { $in: hostIds } }).select("name username avatar").lean() : [];
    const hostMap = new Map(hosts.map((h) => [h._id.toString(), h]));

    res.status(200).json({
        success: true,
        data: spaces.map((s) => ({ ...s, host: hostMap.get(s.hostId.toString()) || null })),
    });
});

// @route POST /api/v1/spaces
exports.createSpace = asyncHandler(async (req, res) => {
    const hostId = (req.user._id || req.user.id).toString();
    const { title, category = "general" } = req.body || {};
    if (!title || String(title).trim().length < 2) {
        return res.status(400).json({ success: false, message: "Space title is required" });
    }

    const roomName = `space_${hostId}_${Date.now()}`;
    const space = await LiveStream.create({
        kind: "audio_space",
        title: String(title).trim().slice(0, 140),
        category: String(category || "general").trim().slice(0, 40),
        hostId,
        roomName,
        speakerIds: [hostId],
        viewerCount: 1,
        peakViewers: 1,
    });

    const user = await User.findById(hostId).select("name username avatar").lean();
    const token = mintLiveKitToken({
        identity: hostId,
        name: user?.name || user?.username || "Host",
        roomName,
        canPublish: true,
        canSubscribe: true,
    });

    res.status(201).json({
        success: true,
        data: { space, token, livekitUrl: getLiveKitConfig().publicUrl, canPublish: true },
    });
});

// @route POST /api/v1/spaces/:id/join
exports.joinSpace = asyncHandler(async (req, res) => {
    if (!OBJECT_ID_RE.test(String(req.params.id || ""))) {
        return res.status(400).json({ success: false, message: "Invalid space ID" });
    }
    const userId = (req.user._id || req.user.id).toString();
    const space = await LiveStream.findOne({ _id: req.params.id, kind: "audio_space" });
    if (!space || space.status !== "live") {
        return res.status(404).json({ success: false, message: "Live audio space not found" });
    }

    if (await checkMutualBlock(userId, [space.hostId.toString()])) {
        return res.status(403).json({ success: false, message: "Blocked from joining this Space" });
    }

    const canPublish =
        space.hostId.toString() === userId ||
        space.speakerIds.some((id) => id.toString() === userId);

    space.viewerCount = (space.viewerCount || 0) + 1;
    space.peakViewers = Math.max(space.peakViewers || 0, space.viewerCount);
    await space.save();

    const user = await User.findById(userId).select("name username avatar").lean();
    const host = await User.findById(space.hostId).select("name username avatar").lean();
    const speakers = await User.find({ _id: { $in: space.speakerIds } }).select("name username avatar").lean();
    const token = mintLiveKitToken({
        identity: userId,
        name: user?.name || user?.username || "Listener",
        roomName: space.roomName,
        canPublish,
        canSubscribe: true,
    });

    res.status(200).json({
        success: true,
        data: {
            space: { ...space.toObject(), host, speakers },
            token,
            livekitUrl: getLiveKitConfig().publicUrl,
            canPublish,
        },
    });
});

// @route POST /api/v1/spaces/:id/hand
exports.toggleRaiseHand = asyncHandler(async (req, res) => {
    if (!OBJECT_ID_RE.test(String(req.params.id || ""))) {
        return res.status(400).json({ success: false, message: "Invalid space ID" });
    }
    const userId = (req.user._id || req.user.id).toString();
    const space = await LiveStream.findOne({ _id: req.params.id, kind: "audio_space", status: "live" });
    if (!space) {
        return res.status(404).json({ success: false, message: "Space not found" });
    }

    const hasRaised = space.handRaisedIds.some((id) => id.toString() === userId);
    if (hasRaised) {
        space.handRaisedIds = space.handRaisedIds.filter((id) => id.toString() !== userId);
    } else {
        space.handRaisedIds.push(userId);
    }
    await space.save();

    await publishRealtime("space_events", {
        event: "space:hand_toggled",
        spaceId: space._id.toString(),
        userId,
        raised: !hasRaised,
    });

    res.status(200).json({ success: true, data: { raised: !hasRaised, handRaisedIds: space.handRaisedIds } });
});

// @route PATCH /api/v1/spaces/:id/speakers/:userId
exports.updateSpaceSpeaker = asyncHandler(async (req, res) => {
    if (!OBJECT_ID_RE.test(String(req.params.id || "")) || !OBJECT_ID_RE.test(String(req.params.userId || ""))) {
        return res.status(400).json({ success: false, message: "Invalid space or user ID" });
    }
    const actorId = (req.user._id || req.user.id).toString();
    const targetUserId = String(req.params.userId);
    const { action = "promote" } = req.body || {};

    const space = await LiveStream.findOne({ _id: req.params.id, kind: "audio_space", status: "live" });
    if (!space) {
        return res.status(404).json({ success: false, message: "Space not found" });
    }
    if (space.hostId.toString() !== actorId) {
        return res.status(403).json({ success: false, message: "Only the Space host can manage speakers" });
    }

    if (action === "promote") {
        if (!space.speakerIds.some((id) => id.toString() === targetUserId)) {
            space.speakerIds.push(targetUserId);
        }
        space.handRaisedIds = space.handRaisedIds.filter((id) => id.toString() !== targetUserId);
    } else if (action === "demote" && targetUserId !== space.hostId.toString()) {
        space.speakerIds = space.speakerIds.filter((id) => id.toString() !== targetUserId);
    }
    await space.save();

    const targetToken = mintLiveKitToken({
        identity: targetUserId,
        roomName: space.roomName,
        canPublish: action === "promote",
        canSubscribe: true,
    });

    await publishRealtime("space_events", {
        event: "space:speaker_updated",
        spaceId: space._id.toString(),
        targetUserId,
        action,
        canPublish: action === "promote",
        token: targetToken,
    });

    // Deliver token strictly via target user's private socket room
    res.status(200).json({ success: true, data: { speakerIds: space.speakerIds } });
});

// @route POST /api/v1/spaces/:id/end
exports.endSpace = asyncHandler(async (req, res) => {
    if (!OBJECT_ID_RE.test(String(req.params.id || ""))) {
        return res.status(400).json({ success: false, message: "Invalid space ID" });
    }
    const actorId = (req.user._id || req.user.id).toString();
    const space = await LiveStream.findOne({ _id: req.params.id, kind: "audio_space" });
    if (!space) {
        return res.status(404).json({ success: false, message: "Space not found" });
    }
    if (space.hostId.toString() !== actorId) {
        return res.status(403).json({ success: false, message: "Only host can end the Space" });
    }

    space.status = "ended";
    space.endedAt = new Date();
    await space.save();

    await publishRealtime("space_events", {
        event: "space:ended",
        spaceId: space._id.toString(),
    });

    res.status(200).json({ success: true, data: space });
});
