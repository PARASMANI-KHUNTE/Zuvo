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
    isRead: {
        type: Boolean,
        default: false
    }
}, { timestamps: true });

messageSchema.index({ conversationId: 1, createdAt: 1 });

module.exports = mongoose.models.Message || mongoose.model("Message", messageSchema);
