const mongoose = require("mongoose");

const highlightItemSchema = new mongoose.Schema({
    storyId: { type: mongoose.Schema.Types.ObjectId, default: null },
    media: {
        url: { type: String, default: "" },
        type: { type: String, enum: ["image", "video", "text"], default: "image" },
        publicId: { type: String, default: "" },
    },
    caption: { type: String, trim: true, maxlength: 280, default: "" },
    backgroundColor: { type: String, default: "#18181B" },
    addedAt: { type: Date, default: Date.now },
}, { _id: false });

const storyHighlightSchema = new mongoose.Schema({
    author: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
    },
    title: {
        type: String,
        required: true,
        trim: true,
        maxlength: 40,
    },
    coverUrl: {
        type: String,
        default: "",
    },
    items: {
        type: [highlightItemSchema],
        default: [],
    },
}, { timestamps: true });

module.exports = mongoose.models.StoryHighlight || mongoose.model("StoryHighlight", storyHighlightSchema);
