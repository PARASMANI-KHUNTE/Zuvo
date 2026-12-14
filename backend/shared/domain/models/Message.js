const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema({
    conversationId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Conversation",
        required: true
    },
    sender: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    messageType: {
        type: String,
        enum: ["text", "media", "voice", "system", "call_log", "offer", "booking"],
        default: "text"
    },
    content: {
        type: String,
        required: function () { return !this.attachments || this.attachments.length === 0; }
    },
    attachments: [{
        _id: false,
        url: { type: String, required: true },
        publicId: String,
        fileType: String // image, video, audio, document, raw
    }],
    replyToMessageId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Message",
        default: null
    },
    replyPreview: {
        _id: false,
        content: { type: String, default: "" },
        senderName: { type: String, default: "" },
        messageType: { type: String, default: "text" }
    },
    reactions: [{
        _id: false,
        emoji: { type: String, required: true, maxlength: 16 },
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        createdAt: { type: Date, default: Date.now }
    }],
    voiceMeta: {
        _id: false,
        durationSec: { type: Number, default: 0 },
        waveform: [{ type: Number }]
    },
    systemEvent: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    },
    callMeta: {
        _id: false,
        callSessionId: { type: mongoose.Schema.Types.ObjectId, ref: "CallSession", default: null },
        callType: { type: String, enum: ["audio", "video"], default: "audio" },
        callStatus: { type: String, enum: ["completed", "missed", "declined"], default: "completed" },
        durationSec: { type: Number, default: 0, min: 0 }
    },
    metadata: {
        _id: false,
        listingId: { type: mongoose.Schema.Types.ObjectId, ref: "Listing", default: null },
        listingTitle: { type: String, default: "" },
        amount: { type: Number, min: 0, default: null },
        currency: { type: String, default: "USD" },
        bookingDates: { type: String, default: "" },
        offerStatus: {
            type: String,
            enum: ["pending", "accepted", "countered", "declined"],
            default: "pending"
        },
        respondedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
    },
    viewOnce: {
        type: Boolean,
        default: false
    },
    viewedBy: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
    }],
    expiresAt: {
        type: Date,
        default: null
    },
    isRead: {
        type: Boolean,
        default: false
    }
}, { timestamps: true });

messageSchema.index({ conversationId: 1, createdAt: 1 });
messageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.models.Message || mongoose.model("Message", messageSchema);
