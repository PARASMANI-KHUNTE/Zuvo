const mongoose = require("mongoose");
const slugify = require("slugify");
const softDelete = require("../softDelete");

const communityRuleSchema = new mongoose.Schema({
    order: { type: Number, required: true, min: 1 },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 500, default: "" }
}, { _id: false });

const communitySchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, "Community name is required"],
        trim: true,
        minlength: 2,
        maxlength: 60
    },
    slug: {
        type: String,
        unique: true,
        lowercase: true,
        trim: true,
        index: true
    },
    description: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: ""
    },
    icon: {
        type: String,
        default: ""
    },
    banner: {
        type: String,
        default: ""
    },
    category: {
        type: String,
        trim: true,
        maxlength: 40,
        default: "general"
    },
    visibility: {
        type: String,
        enum: ["public", "restricted", "private"],
        default: "public",
        index: true
    },
    rules: {
        type: [communityRuleSchema],
        default: []
    },
    flairs: {
        type: [String],
        default: []
    },
    automodSettings: {
        minAccountAgeDays: { type: Number, default: 0, min: 0 },
        minKarma: { type: Number, default: 0, min: 0 },
        blockedKeywords: { type: [String], default: [] },
        aiToxicityThreshold: { type: Number, default: 0.75, min: 0.1, max: 1.0 }
    },
    ownerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    membersCount: {
        type: Number,
        default: 1,
        min: 0
    },
    postsCount: {
        type: Number,
        default: 0,
        min: 0
    }
}, {
    timestamps: true
});

communitySchema.pre("validate", async function () {
    if (!this.slug || this.isModified("name")) {
        let baseSlug = slugify(this.name || "community", { lower: true, strict: true }).slice(0, 48);
        if (!baseSlug) baseSlug = `c-${Date.now()}`;
        let candidate = baseSlug;
        let counter = 1;
        while (await mongoose.models.Community?.findOne({ slug: candidate, _id: { $ne: this._id } }).select("_id").lean()) {
            candidate = `${baseSlug}-${counter++}`;
        }
        this.slug = candidate;
    }
});

communitySchema.plugin(softDelete);

module.exports = mongoose.models.Community || mongoose.model("Community", communitySchema);
