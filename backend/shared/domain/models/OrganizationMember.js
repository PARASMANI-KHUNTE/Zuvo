const mongoose = require("mongoose");

const ORG_ROLES = [
    "OWNER",
    "ADMIN",
    "CONTENT_EDITOR",
    "MODERATOR",
    "RECRUITER",
    "MARKETPLACE_MANAGER",
    "ANALYST"
];

const organizationMemberSchema = new mongoose.Schema({
    orgId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Organization",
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
        enum: ORG_ROLES,
        default: "ANALYST",
        required: true
    },
    permissions: {
        type: [String],
        default: []
    },
    status: {
        type: String,
        enum: ["INVITED", "ACTIVE", "SUSPENDED"],
        default: "ACTIVE",
        index: true
    },
    invitedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null
    }
}, {
    timestamps: true
});

organizationMemberSchema.index({ orgId: 1, userId: 1 }, { unique: true });

module.exports = mongoose.models.OrganizationMember || mongoose.model("OrganizationMember", organizationMemberSchema);
