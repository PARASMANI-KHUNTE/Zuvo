const { asyncHandler, models, redisClient, MessageBus, communityVisibility } = require("@zuvo/shared");
const { getLiveKitConfig, mintLiveKitToken, verifyLiveKitWebhook, triggerHlsEgress } = require("../utils/livekitToken");

const LiveStream = models.LiveStream();
const Relationship = models.Relationship();
const User = models.User();

async function publishStreamEvent(payload) {
    if (redisClient?.isOpen) {
        await redisClient.publish("stream_events", JSON.stringify(payload)).catch(() => null);
    }
}

async function isBlockedBetween(userA, userB) {
    if (!userA || !userB || String(userA) === String(userB)) return false;
    const hit = await Relationship.exists({
        status: "blocked",
        $or: [
            { follower: userA, following: userB },
            { follower: userB, following: userA },
        ],
    });
    return Boolean(hit);
}

// @route GET /api/v1/streams
exports.listStreams = asyncHandler(async (req, res) => {
    const status = req.query.status === "ended" ? "ended" : "live";
    const viewerId = (req.user?._id || req.user?.id || "").toString();
    const hiddenCommunityIds = await communityVisibility.getHiddenPrivateCommunityIds(viewerId, {
        isAdmin: req.user?.role === "admin",
    });
    const streamFilter = { kind: "video_stream", status };
    if (hiddenCommunityIds.length > 0) {
        streamFilter.communityId = { $nin: hiddenCommunityIds };
    }
    const streams = await LiveStream.find(streamFilter)
        .sort({ viewerCount: -1, createdAt: -1 })
        .limit(30)
        .lean();

    const hostIds = [...new Set(streams.map((s) => s.hostId.toString()))];
    const hosts = hostIds.length ? await User.find({ _id: { $in: hostIds } }).select("name username avatar").lean() : [];
    const hostMap = new Map(hosts.map((h) => [h._id.toString(), h]));

    res.status(200).json({
        success: true,
        data: streams.map((s) => ({ ...s, host: hostMap.get(s.hostId.toString()) || null })),
    });
});

const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;

function sanitizeRecordingUrl(raw) {
    if (!raw || typeof raw !== "string") return "";
    const trimmed = raw.trim();
    if (!trimmed) return "";
    try {
        const u = new URL(trimmed);
        return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "";
    } catch {
        return "";
    }
}

// @route POST /api/v1/streams
exports.createStream = asyncHandler(async (req, res) => {
    const hostId = (req.user._id || req.user.id).toString();
    const { title, category = "general", slowModeSec = 0 } = req.body || {};
    if (!title || String(title).trim().length < 2) {
        return res.status(400).json({ success: false, message: "Stream title is required" });
    }

    const verifiedOrgId = req.orgContext?.orgId || null;
    const verifiedCommunityId = req.communityContext?.communityId || null;

    const roomName = `stream_${hostId}_${Date.now()}`;
    const stream = await LiveStream.create({
        kind: "video_stream",
        title: String(title).trim().slice(0, 140),
        category: String(category || "general").trim().slice(0, 40),
        hostId,
        organizationId: verifiedOrgId,
        communityId: verifiedCommunityId,
        roomName,
        slowModeSec: Math.min(60, Math.max(0, Number(slowModeSec) || 0)),
        viewerCount: 1,
        peakViewers: 1,
    });

    const egress = await triggerHlsEgress(roomName, stream._id.toString());
    stream.egressId = egress.egressId;
    stream.hlsUrl = egress.hlsUrl;
    await stream.save();

    const user = await User.findById(hostId).select("name username avatar").lean();
    const token = mintLiveKitToken({
        identity: hostId,
        name: user?.name || user?.username || "Broadcaster",
        roomName,
        canPublish: true,
        canSubscribe: true,
    });

    res.status(201).json({
        success: true,
        data: {
            stream,
            token,
            livekitUrl: getLiveKitConfig().publicUrl,
            canPublish: true,
        },
    });
});

// @route GET /api/v1/streams/:id
exports.getStream = asyncHandler(async (req, res) => {
    if (!OBJECT_ID_RE.test(String(req.params.id))) {
        return res.status(400).json({ success: false, message: "Invalid stream ID" });
    }
    const viewerId = (req.user?._id || req.user?.id || "").toString();
    const stream = await LiveStream.findOne({ _id: req.params.id, kind: "video_stream" }).lean();
    if (!stream) {
        return res.status(404).json({ success: false, message: "Live stream not found" });
    }

    if (
        stream.communityId &&
        !(await communityVisibility.canAccessCommunityContent(stream.communityId, viewerId, {
            isAdmin: req.user?.role === "admin",
        }))
    ) {
        return res.status(404).json({ success: false, message: "Live stream not found" });
    }

    if (viewerId && (await isBlockedBetween(viewerId, stream.hostId.toString()))) {
        return res.status(403).json({ success: false, message: "Access to this stream is blocked" });
    }

    const host = await User.findById(stream.hostId).select("name username avatar").lean();
    const canPublish = Boolean(
        viewerId &&
            stream.status === "live" &&
            (stream.hostId.toString() === viewerId ||
                (stream.coHostIds || []).some((id) => id.toString() === viewerId))
    );

    const token =
        viewerId && stream.status === "live"
            ? mintLiveKitToken({
                  identity: viewerId,
                  name: req.user?.name || req.user?.username || "Viewer",
                  roomName: stream.roomName,
                  canPublish,
                  canSubscribe: true,
              })
            : null;

    res.status(200).json({
        success: true,
        data: {
            stream: { ...stream, host },
            token,
            livekitUrl: getLiveKitConfig().publicUrl,
            canPublish,
        },
    });
});

// @route POST /api/v1/streams/:id/cohost/request
exports.requestCohost = asyncHandler(async (req, res) => {
    if (!OBJECT_ID_RE.test(String(req.params.id || ""))) {
        return res.status(400).json({ success: false, message: "Invalid stream ID" });
    }
    const userId = (req.user._id || req.user.id).toString();
    const stream = await LiveStream.findOne({ _id: req.params.id, kind: "video_stream", status: "live" });
    if (!stream) {
        return res.status(404).json({ success: false, message: "Live stream not found" });
    }
    if (
        stream.communityId &&
        !(await communityVisibility.canAccessCommunityContent(stream.communityId, userId, {
            isAdmin: req.user?.role === "admin",
        }))
    ) {
        return res.status(404).json({ success: false, message: "Live stream not found" });
    }
    if (await isBlockedBetween(userId, stream.hostId.toString())) {
        return res.status(403).json({ success: false, message: "Blocked from requesting co-host" });
    }

    if (!stream.handRaisedIds.some((id) => id.toString() === userId)) {
        stream.handRaisedIds.push(userId);
        await stream.save();
    }

    const user = await User.findById(userId).select("name username avatar").lean();
    await publishStreamEvent({
        event: "stream:cohost_requested",
        streamId: stream._id.toString(),
        user: user || { _id: userId },
    });

    res.status(200).json({ success: true, message: "Co-host request sent" });
});

// @route POST /api/v1/streams/:id/cohost/approve
exports.approveCohost = asyncHandler(async (req, res) => {
    if (!OBJECT_ID_RE.test(String(req.params.id || ""))) {
        return res.status(400).json({ success: false, message: "Invalid stream ID" });
    }
    const hostId = (req.user._id || req.user.id).toString();
    const { userId: targetUserId, approve = true } = req.body || {};

    if (!targetUserId || !OBJECT_ID_RE.test(String(targetUserId))) {
        return res.status(400).json({ success: false, message: "Valid userId is required" });
    }

    const stream = await LiveStream.findOne({ _id: req.params.id, kind: "video_stream", status: "live" });
    if (!stream) {
        return res.status(404).json({ success: false, message: "Live stream not found" });
    }
    if (stream.hostId.toString() !== hostId) {
        return res.status(403).json({ success: false, message: "Only broadcaster can approve co-hosts" });
    }
    if (!targetUserId) {
        return res.status(400).json({ success: false, message: "userId is required" });
    }

    stream.handRaisedIds = stream.handRaisedIds.filter((id) => id.toString() !== String(targetUserId));
    if (approve) {
        if (!stream.coHostIds.some((id) => id.toString() === String(targetUserId))) {
            stream.coHostIds.push(targetUserId);
        }
    } else {
        stream.coHostIds = stream.coHostIds.filter((id) => id.toString() !== String(targetUserId));
    }
    await stream.save();

    const token = mintLiveKitToken({
        identity: String(targetUserId),
        roomName: stream.roomName,
        canPublish: Boolean(approve),
        canSubscribe: true,
    });

    await publishStreamEvent({
        event: "stream:cohost_granted",
        streamId: stream._id.toString(),
        userId: String(targetUserId),
        canPublish: Boolean(approve),
        token,
    });

    // Do NOT return another user's LiveKit publisher token to the caller HTTP response
    res.status(200).json({ success: true, data: { coHostIds: stream.coHostIds } });
});

// @route POST /api/v1/streams/:id/end
exports.endStream = asyncHandler(async (req, res) => {
    if (!OBJECT_ID_RE.test(String(req.params.id || ""))) {
        return res.status(400).json({ success: false, message: "Invalid stream ID" });
    }
    const hostId = (req.user._id || req.user.id).toString();
    const stream = await LiveStream.findOne({ _id: req.params.id, kind: "video_stream" });
    if (!stream) {
        return res.status(404).json({ success: false, message: "Live stream not found" });
    }
    if (stream.hostId.toString() !== hostId) {
        return res.status(403).json({ success: false, message: "Only broadcaster can end the stream" });
    }

    stream.status = "ended";
    stream.endedAt = new Date();
    await stream.save();

    await publishStreamEvent({ event: "stream:ended", streamId: stream._id.toString() });

    if (stream.recordingUrl || req.body?.recordingUrl) {
        const safeUrl = sanitizeRecordingUrl(req.body?.recordingUrl) || sanitizeRecordingUrl(stream.recordingUrl);
        if (safeUrl) {
            await MessageBus.publish("zuvo_tasks", {
                type: "LIVE_VOD_ARCHIVE",
                streamId: stream._id.toString(),
                hostId,
                title: stream.title,
                recordingUrl: safeUrl,
            }).catch(() => null);
        }
    }

    res.status(200).json({ success: true, data: stream });
});

// @route POST /webhooks/livekit
exports.handleLiveKitWebhook = asyncHandler(async (req, res) => {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body || {});
    const verified = verifyLiveKitWebhook(rawBody, req.headers.authorization, process.env);

    if (!verified.valid) {
        return res.status(401).json({ success: false, message: "Invalid LiveKit webhook signature" });
    }

    const evt = verified.event || {};
    if (evt.event === "egress_ended" && evt.egressInfo?.roomName) {
        const recordingUrl =
            evt.egressInfo?.fileResults?.[0]?.location ||
            evt.egressInfo?.streamResults?.[0]?.url ||
            "";
        const stream = await LiveStream.findOneAndUpdate(
            { roomName: evt.egressInfo.roomName },
            { ...(recordingUrl ? { recordingUrl } : {}) },
            { new: true }
        );
        if (stream && recordingUrl) {
            await MessageBus.publish("zuvo_tasks", {
                type: "LIVE_VOD_ARCHIVE",
                streamId: stream._id.toString(),
                hostId: stream.hostId.toString(),
                title: stream.title,
                recordingUrl,
            }).catch(() => null);
        }
    }

    res.status(200).json({ success: true });
});
