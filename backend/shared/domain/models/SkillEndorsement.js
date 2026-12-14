const mongoose = require("mongoose");

const skillEndorsementSchema = new mongoose.Schema({
    targetUserId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    endorserUserId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    skill: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
        maxlength: 50
    }
}, {
    timestamps: true
});

skillEndorsementSchema.index({ targetUserId: 1, endorserUserId: 1, skill: 1 }, { unique: true });

module.exports = mongoose.models.SkillEndorsement || mongoose.model("SkillEndorsement", skillEndorsementSchema);
