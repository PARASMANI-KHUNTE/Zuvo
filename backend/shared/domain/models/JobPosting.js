const mongoose = require("mongoose");
const softDelete = require("../softDelete");

const jobPostingSchema = new mongoose.Schema({
    orgId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Organization",
        required: true,
        index: true
    },
    postedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    title: {
        type: String,
        required: [true, "Job title is required"],
        trim: true,
        maxlength: 120
    },
    description: {
        type: String,
        required: [true, "Job description is required"],
        trim: true,
        maxlength: 6000
    },
    workplaceType: {
        type: String,
        enum: ["remote", "hybrid", "onsite"],
        default: "remote",
        index: true
    },
    employmentType: {
        type: String,
        enum: ["full-time", "part-time", "contract", "internship", "freelance"],
        default: "full-time",
        index: true
    },
    location: {
        type: String,
        trim: true,
        maxlength: 100,
        default: "Remote"
    },
    salaryRange: {
        min: { type: Number, min: 0, default: null },
        max: { type: Number, min: 0, default: null },
        currency: { type: String, trim: true, maxlength: 8, default: "USD" }
    },
    skillsRequired: {
        type: [String],
        default: []
    },
    status: {
        type: String,
        enum: ["open", "paused", "closed"],
        default: "open",
        index: true
    },
    applicationsCount: {
        type: Number,
        default: 0,
        min: 0
    }
}, {
    timestamps: true
});

jobPostingSchema.index({ status: 1, createdAt: -1 });
jobPostingSchema.plugin(softDelete);

module.exports = mongoose.models.JobPosting || mongoose.model("JobPosting", jobPostingSchema);
