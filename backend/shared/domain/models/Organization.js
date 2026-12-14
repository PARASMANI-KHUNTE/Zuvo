const mongoose = require("mongoose");
const slugify = require("slugify");
const softDelete = require("../softDelete");

const organizationSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, "Organization name is required"],
        trim: true,
        minlength: 2,
        maxlength: 80
    },
    slug: {
        type: String,
        unique: true,
        lowercase: true,
        trim: true,
        index: true
    },
    tagline: {
        type: String,
        trim: true,
        maxlength: 140,
        default: ""
    },
    description: {
        type: String,
        trim: true,
        maxlength: 2000,
        default: ""
    },
    logo: {
        type: String,
        default: ""
    },
    banner: {
        type: String,
        default: ""
    },
    industry: {
        type: String,
        trim: true,
        maxlength: 60,
        default: ""
    },
    size: {
        type: String,
        enum: ["1-10", "11-50", "51-200", "201-1000", "1000+", ""],
        default: ""
    },
    website: {
        type: String,
        trim: true,
        maxlength: 250,
        default: ""
    },
    location: {
        type: String,
        trim: true,
        maxlength: 100,
        default: ""
    },
    verified: {
        type: Boolean,
        default: false
    },
    ownerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    followersCount: {
        type: Number,
        default: 0,
        min: 0
    },
    membersCount: {
        type: Number,
        default: 1,
        min: 0
    }
}, {
    timestamps: true
});

organizationSchema.pre("validate", async function () {
    if (!this.slug || this.isModified("name")) {
        let baseSlug = slugify(this.name || "org", { lower: true, strict: true }).slice(0, 48);
        if (!baseSlug) baseSlug = `org-${Date.now()}`;
        let candidate = baseSlug;
        let counter = 1;
        while (await mongoose.models.Organization?.findOne({ slug: candidate, _id: { $ne: this._id } }).select("_id").lean()) {
            candidate = `${baseSlug}-${counter++}`;
        }
        this.slug = candidate;
    }
});

organizationSchema.plugin(softDelete);

module.exports = mongoose.models.Organization || mongoose.model("Organization", organizationSchema);
