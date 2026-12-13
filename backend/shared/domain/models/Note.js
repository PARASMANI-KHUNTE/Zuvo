const mongoose = require("mongoose");

const noteSchema = new mongoose.Schema({
    author: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        unique: true,
    },
    content: {
        type: String,
        required: true,
        trim: true,
        maxlength: [60, "Inbox note cannot exceed 60 characters"],
    },
    musicTitle: {
        type: String,
        trim: true,
        maxlength: 60,
        default: "",
    },
    audience: {
        type: String,
        enum: ["followers", "close_friends"],
        default: "followers",
    },
    expiresAt: {
        type: Date,
        default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
}, {
    timestamps: true,
});

noteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.models.Note || mongoose.model("Note", noteSchema);
