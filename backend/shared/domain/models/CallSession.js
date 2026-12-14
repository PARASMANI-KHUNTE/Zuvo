const mongoose = require("mongoose");

const callSessionSchema = new mongoose.Schema({
    conversationId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Conversation",
        required: true,
        index: true,
    },
    initiatorId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
    },
    participants: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
    }],
    activeParticipantIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
    }],
    callType: {
        type: String,
        enum: ["audio", "video"],
        default: "audio",
    },
    roomName: {
        type: String,
        required: true,
        unique: true,
        index: true,
    },
    status: {
        type: String,
        enum: ["ringing", "active", "ended", "declined", "missed"],
        default: "ringing",
        index: true,
    },
    startedAt: {
        type: Date,
        default: null,
    },
    endedAt: {
        type: Date,
        default: null,
    },
    durationSec: {
        type: Number,
        default: 0,
        min: 0,
    },
}, {
    timestamps: true,
});

module.exports = mongoose.models.CallSession || mongoose.model("CallSession", callSessionSchema);
