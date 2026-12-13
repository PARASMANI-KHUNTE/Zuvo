const mongoose = require("mongoose");

const pollVoteSchema = new mongoose.Schema({
    postId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Post",
        required: true,
        index: true,
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
    },
    optionId: {
        type: String,
        required: true,
        trim: true,
    },
}, {
    timestamps: true,
});

// Guarantees at-most-once voting per user per poll under concurrency
pollVoteSchema.index({ postId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.models.PollVote || mongoose.model("PollVote", pollVoteSchema);
