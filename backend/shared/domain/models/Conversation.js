const mongoose = require("mongoose");

const conversationThemeSchema = new mongoose.Schema({
    presetId: { type: String, default: "default" },
    name: { type: String, default: "Default Noir" },
    accentColor: { type: String, default: "#FFFFFF" },
    senderBubbleColor: { type: String, default: "#FFFFFF" },
    senderTextColor: { type: String, default: "#09090B" },
    receiverBubbleColor: { type: String, default: "#18181B" },
    receiverTextColor: { type: String, default: "#FAFAFA" },
    wallpaperType: { type: String, enum: ["solid", "gradient", "pattern", "image"], default: "solid" },
    wallpaperValue: { type: String, default: "#09090B" },
    wallpaperBlur: { type: Boolean, default: false },
    quickEmoji: { type: String, default: "❤️" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedAt: { type: Date, default: null },
}, { _id: false });

const conversationSchema = new mongoose.Schema({
    participants: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
    }],
    isGroup: {
        type: Boolean,
        default: false
    },
    groupName: {
        type: String,
        trim: true
    },
    groupAdmin: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
    },
    lastMessage: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Message"
    },
    theme: {
        type: conversationThemeSchema,
        default: () => ({})
    },
    ephemeralMode: {
        type: String,
        enum: ["off", "after_read", "24h", "7d"],
        default: "off"
    },
    contextType: {
        type: String,
        enum: ["general", "marketplace", "job", "org_support"],
        default: "general",
        index: true
    },
    contextRefId: {
        type: mongoose.Schema.Types.ObjectId,
        default: null,
        index: true
    }
}, { timestamps: true });

// FIX K1/D2: Index for participant lookups — critical for "find all conversations for a user"
conversationSchema.index({ participants: 1 });
conversationSchema.index({ updatedAt: -1 }); // For sorting by most recent

module.exports = mongoose.models.Conversation || mongoose.model("Conversation", conversationSchema);
