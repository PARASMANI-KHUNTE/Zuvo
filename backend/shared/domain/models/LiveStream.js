const mongoose = require("mongoose");

const liveStreamSchema = new mongoose.Schema({
    kind: {
        type: String,
        enum: ["video_stream", "audio_space"],
        default: "video_stream",
        index: true,
    },
    title: {
        type: String,
        required: [true, "Stream title is required"],
        trim: true,
        maxlength: 140,
    },
    category: {
        type: String,
        trim: true,
        maxlength: 40,
        default: "general",
    },
    hostId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
    },
    organizationId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Organization",
        default: null,
    },
    communityId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Community",
        default: null,
    },
    roomName: {
        type: String,
        required: true,
        unique: true,
        index: true,
    },
    status: {
        type: String,
        enum: ["live", "ended"],
        default: "live",
        index: true,
    },
    speakerIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
    }],
    handRaisedIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
    }],
    coHostIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
    }],
    pinnedComment: {
        id: String,
        userId: String,
        username: String,
        text: String,
    },
    viewerCount: {
        type: Number,
        default: 0,
        min: 0,
    },
    peakViewers: {
        type: Number,
        default: 0,
        min: 0,
    },
    heartsCount: {
        type: Number,
        default: 0,
        min: 0,
    },
    slowModeSec: {
        type: Number,
        default: 0,
        min: 0,
        max: 60,
    },
    hlsUrl: {
        type: String,
        default: "",
    },
    recordingUrl: {
        type: String,
        default: "",
    },
    egressId: {
        type: String,
        default: "",
    },
    vodPostId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Post",
        default: null,
    },
    startedAt: {
        type: Date,
        default: Date.now,
    },
    endedAt: {
        type: Date,
        default: null,
    },
}, {
    timestamps: true,
});

liveStreamSchema.index({ status: 1, kind: 1, createdAt: -1 });

module.exports = mongoose.models.LiveStream || mongoose.model("LiveStream", liveStreamSchema);
