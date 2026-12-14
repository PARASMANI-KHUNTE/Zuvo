const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const { models, MessageBus } = require("@zuvo/shared");
const { buildGatewayCspDirectives } = require("../gateway/src/cspDirectives");
const { mintLiveKitToken, verifyLiveKitWebhook } = require("../services/live/src/utils/livekitToken");
const callCtrl = require("../services/live/src/controllers/callController");
const streamCtrl = require("../services/live/src/controllers/streamController");

const oid = () => new mongoose.Types.ObjectId().toString();

function invoke(fn, req) {
    let resolveDone;
    const done = new Promise((res) => { resolveDone = res; });
    const res = {
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; resolveDone({ statusCode: this.statusCode, body: payload }); return this; },
    };
    fn({ ip: "127.0.0.1", headers: {}, params: {}, query: {}, body: {}, ...req }, res, (err) => {
        if (err) res.status(500).json({ success: false, message: err.message });
    });
    return done;
}

test("Phase 4 (#127): Gateway CSP directives allow configured LiveKit, Google Avatar & HLS CDN origins without unsafe wildcards", () => {
    const directives = buildGatewayCspDirectives({
        CORS_ORIGIN: "https://app.zuvo.example",
        LIVEKIT_PUBLIC_URL: "https://live.zuvo.example",
        MEDIA_CDN_ORIGINS: "https://cdn.zuvo.example",
        HLS_CDN_ORIGINS: "https://hls.zuvo.example",
    });

    assert.ok(directives["connect-src"].includes("https://live.zuvo.example"));
    assert.ok(directives["connect-src"].includes("wss://live.zuvo.example"));
    assert.ok(directives["connect-src"].includes("https://app.zuvo.example"));
    assert.ok(directives["media-src"].includes("https://hls.zuvo.example"));
    assert.ok(directives["img-src"].includes("https://lh3.googleusercontent.com"));
    assert.equal(directives["connect-src"].includes("*"), false);
    assert.equal(directives["media-src"].includes("*"), false);
});

test("Phase 4 (#142/#120): mintLiveKitToken scopes room/publish permissions and verifyLiveKitWebhook checks SHA-256 + HMAC in constant time", () => {
    const env = { LIVEKIT_API_KEY: "devkey", LIVEKIT_API_SECRET: "devsecretdevsecretdevsecretdevsecret" };
    const token = mintLiveKitToken(
        { identity: "u1", name: "Alice", roomName: "stream_123", canPublish: false, canSubscribe: true },
        env
    );
    const decoded = jwt.verify(token, env.LIVEKIT_API_SECRET);
    assert.equal(decoded.iss, "devkey");
    assert.equal(decoded.sub, "u1");
    assert.equal(decoded.video.room, "stream_123");
    assert.equal(decoded.video.canPublish, false);
    assert.equal(decoded.video.canSubscribe, true);

    const rawBody = JSON.stringify({ event: "egress_ended", egressInfo: { roomName: "stream_123" } });
    const sha256 = crypto.createHash("sha256").update(rawBody).digest("base64");
    const signedJwt = jwt.sign({ iss: "devkey", sha256, exp: Math.floor(Date.now() / 1000) + 60 }, env.LIVEKIT_API_SECRET);

    const valid = verifyLiveKitWebhook(rawBody, `Bearer ${signedJwt}`, env);
    assert.equal(valid.valid, true);
    assert.equal(valid.event.event, "egress_ended");

    const tampered = verifyLiveKitWebhook(rawBody + " ", `Bearer ${signedJwt}`, env);
    assert.equal(tampered.valid, false);
});

test("Phase 4 (#142/#143): initiateCall fails 403 for blocked users and endCall persists call_log message", async () => {
    const Conversation = models.Conversation();
    const Relationship = models.Relationship();
    const CallSession = models.CallSession();
    const Message = models.Message();

    const origConvFind = Conversation.findById;
    const origRelExists = Relationship.exists;
    const origCallFind = CallSession.findById;
    const origMsgCreate = Message.create;

    const u1 = oid();
    const u2 = oid();
    const convId = oid();

    try {
        Conversation.findById = () => ({
            select: () => ({ lean: async () => ({ _id: convId, participants: [u1, u2] }) }),
        });
        Relationship.exists = async () => ({ _id: oid() });

        const blockedRes = await invoke(callCtrl.initiateCall, {
            user: { _id: u1 },
            body: { conversationId: convId, callType: "video" },
        });
        assert.equal(blockedRes.statusCode, 403);

        // Decline call persists call_log message
        const createdMsgs = [];
        const mockCall = {
            _id: oid(),
            conversationId: convId,
            initiatorId: u1,
            participants: [u1, u2],
            callType: "audio",
            status: "ringing",
            async save() { return this; },
        };
        CallSession.findById = async () => mockCall;
        Message.create = async (doc) => {
            createdMsgs.push(doc);
            return doc;
        };

        const endRes = await invoke(callCtrl.endCall, {
            user: { _id: u2 },
            params: { id: mockCall._id },
            body: { reason: "declined" },
        });
        assert.equal(endRes.statusCode, 200);
        assert.equal(mockCall.status, "declined");
        assert.equal(createdMsgs[0].messageType, "call_log");
        assert.equal(createdMsgs[0].callMeta.callStatus, "declined");
    } finally {
        Conversation.findById = origConvFind;
        Relationship.exists = origRelExists;
        CallSession.findById = origCallFind;
        Message.create = origMsgCreate;
    }
});

test("Phase 4 (#144): Live stream grants publish only to host/approved co-hosts and webhook archives VOD", async () => {
    const LiveStream = models.LiveStream();
    const Relationship = models.Relationship();
    const User = models.User();

    const origFindOne = LiveStream.findOne;
    const origFindOneAndUpdate = LiveStream.findOneAndUpdate;
    const origRelExists = Relationship.exists;
    const origUserFind = User.findById;
    const origPublish = MessageBus.publish;

    const hostId = oid();
    const viewerId = oid();
    const streamId = oid();
    const publishedTasks = [];

    try {
        Relationship.exists = async () => null;
        User.findById = () => ({ select: () => ({ lean: async () => ({ _id: hostId, username: "streamer" }) }) });
        LiveStream.findOne = () => ({
            lean: async () => ({
                _id: streamId,
                kind: "video_stream",
                hostId,
                coHostIds: [],
                roomName: "stream_room_1",
                status: "live",
            }),
        });

        const viewerRes = await invoke(streamCtrl.getStream, {
            user: { _id: viewerId, username: "fan" },
            params: { id: streamId },
        });
        assert.equal(viewerRes.statusCode, 200);
        assert.equal(viewerRes.body.data.canPublish, false);
        const viewerClaims = jwt.decode(viewerRes.body.data.token);
        assert.equal(viewerClaims.video.canPublish, false);

        // Webhook with valid signature triggers LIVE_VOD_ARCHIVE task
        const rawBody = JSON.stringify({
            event: "egress_ended",
            egressInfo: {
                roomName: "stream_room_1",
                fileResults: [{ location: "https://cdn.example.com/replay.mp4" }],
            },
        });
        const sha256 = crypto.createHash("sha256").update(rawBody).digest("base64");
        const signedJwt = jwt.sign(
            { iss: "devkey", sha256, exp: Math.floor(Date.now() / 1000) + 60 },
            "devsecretdevsecretdevsecretdevsecret"
        );
        LiveStream.findOneAndUpdate = async () => ({
            _id: streamId,
            hostId,
            title: "Architecture Deep Dive",
            recordingUrl: "https://cdn.example.com/replay.mp4",
        });
        MessageBus.publish = async (_stream, payload) => {
            publishedTasks.push(payload);
        };

        const hookRes = await invoke(streamCtrl.handleLiveKitWebhook, {
            headers: { authorization: `Bearer ${signedJwt}` },
            body: Buffer.from(rawBody, "utf8"),
        });
        assert.equal(hookRes.statusCode, 200);
        assert.equal(publishedTasks[0].type, "LIVE_VOD_ARCHIVE");
        assert.equal(publishedTasks[0].recordingUrl, "https://cdn.example.com/replay.mp4");
    } finally {
        LiveStream.findOne = origFindOne;
        LiveStream.findOneAndUpdate = origFindOneAndUpdate;
        Relationship.exists = origRelExists;
        User.findById = origUserFind;
        MessageBus.publish = origPublish;
    }
});
