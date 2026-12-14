const mongoose = require("mongoose");

const jobApplicationSchema = new mongoose.Schema({
    jobId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "JobPosting",
        required: true,
        index: true
    },
    orgId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Organization",
        required: true,
        index: true
    },
    applicantId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    resumeUrl: {
        type: String,
        trim: true,
        default: ""
    },
    headline: {
        type: String,
        trim: true,
        maxlength: 160,
        default: ""
    },
    coverNote: {
        type: String,
        trim: true,
        maxlength: 2000,
        default: ""
    },
    status: {
        type: String,
        enum: ["submitted", "reviewing", "shortlisted", "rejected", "hired"],
        default: "submitted",
        index: true
    }
}, {
    timestamps: true
});

jobApplicationSchema.index({ jobId: 1, applicantId: 1 }, { unique: true });

module.exports = mongoose.models.JobApplication || mongoose.model("JobApplication", jobApplicationSchema);
