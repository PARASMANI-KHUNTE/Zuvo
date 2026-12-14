const mongoose = require("mongoose");

const communityMemberSchema = new mongoose.Schema({
    communityId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Community",
        required: true,
        index: true
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    role: {
        type: String,
        enum: ["OWNER", "MODERATOR", "TRUSTED", "MEMBER"],
        default: "MEMBER",
        required: true
    },
    status: {
        type: String,
        enum: ["PENDING", "ACTIVE", "MUTED", "BANNED"],
        default: "ACTIVE",
        index: true
    },
    mutedUntil: {
        type: Date,
        default: null
    },
    banReason: {
        type: String,
        maxlength: 300,
        default: ""
    }
}, {
    timestamps: true
});

communityMemberSchema.index({ communityId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.models.CommunityMember || mongoose.model("CommunityMember", communityMemberSchema);
