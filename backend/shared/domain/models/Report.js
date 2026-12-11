const mongoose = require("mongoose");

const reportSchema = new mongoose.Schema({
    reporter: {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        index: true
    },
    targetType: {
        type: String,
        enum: ["post", "comment", "user"],
        required: true,
        index: true
    },
    targetId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        index: true
    },
    reason: {
        type: String,
        enum: ["spam", "harassment", "hate_speech", "misinformation", "nsfw", "other"],
        required: true
    },
    details: {
        type: String,
        trim: true,
        maxlength: 500,
        default: ""
    },
    status: {
        type: String,
        enum: ["pending", "reviewed", "dismissed", "action_taken"],
        default: "pending",
        index: true
    },
    reviewedBy: {
        type: mongoose.Schema.Types.ObjectId,
        default: null
    },
    resolutionNote: {
        type: String,
        default: ""
    }
}, { timestamps: true });

reportSchema.index({ reporter: 1, targetType: 1, targetId: 1 }, { unique: true });

module.exports = mongoose.models.Report || mongoose.model("Report", reportSchema);
