const mongoose = require("mongoose");

const storyStickerSchema = new mongoose.Schema({
    kind: { type: String, enum: ["mention", "poll", "link", "location"], required: true },
    label: { type: String, trim: true, maxlength: 80, required: true },
    value: { type: String, trim: true, maxlength: 200, default: "" },
}, { _id: false });

const storySchema = new mongoose.Schema({
    author: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
    },
    media: {
        url: { type: String, default: "" },
        type: { type: String, enum: ["image", "video", "text"], default: "image" },
        publicId: { type: String, default: "" },
    },
    caption: {
        type: String,
        trim: true,
        maxlength: 280,
        default: "",
    },
    backgroundColor: {
        type: String,
        default: "#18181B",
        maxlength: 32,
    },
    privacy: {
        type: String,
        enum: ["public", "followers", "close_friends"],
        default: "followers",
    },
    stickers: {
        type: [storyStickerSchema],
        default: [],
    },
    viewsCount: {
        type: Number,
        default: 0,
        min: 0,
    },
    reactions: [{
        _id: false,
        emoji: { type: String, required: true, maxlength: 16 },
        userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        createdAt: { type: Date, default: Date.now },
    }],
    expiresAt: {
        type: Date,
        default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
}, {
    timestamps: true,
});

// Automatic 24h ephemeral expiry via MongoDB TTL monitor
storySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
storySchema.index({ author: 1, expiresAt: -1 });

module.exports = mongoose.models.Story || mongoose.model("Story", storySchema);
