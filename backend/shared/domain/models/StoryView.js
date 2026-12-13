const mongoose = require("mongoose");

const storyViewSchema = new mongoose.Schema({
    storyId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Story",
        required: true,
        index: true,
    },
    viewerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
    },
    viewedAt: {
        type: Date,
        default: Date.now,
    },
});

storyViewSchema.index({ storyId: 1, viewerId: 1 }, { unique: true });
storyViewSchema.index({ viewedAt: 1 }, { expireAfterSeconds: 172800 });

module.exports = mongoose.models.StoryView || mongoose.model("StoryView", storyViewSchema);
