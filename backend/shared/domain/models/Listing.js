const mongoose = require("mongoose");
const slugify = require("slugify");
const softDelete = require("../softDelete");

const listingSchema = new mongoose.Schema({
    listingType: {
        type: String,
        enum: ["sell", "rent", "service"],
        required: true,
        index: true,
    },
    sellerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
    },
    sellerType: {
        type: String,
        enum: ["user", "organization"],
        default: "user",
    },
    organizationId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Organization",
        default: null,
        index: true,
    },
    title: {
        type: String,
        required: [true, "Listing title is required"],
        trim: true,
        minlength: 3,
        maxlength: 120,
    },
    slug: {
        type: String,
        unique: true,
        index: true,
    },
    description: {
        type: String,
        required: [true, "Description is required"],
        trim: true,
        maxlength: 4000,
    },
    category: {
        type: String,
        required: true,
        trim: true,
        lowercase: true,
        maxlength: 50,
        index: true,
    },
    attributes: {
        type: mongoose.Schema.Types.Mixed,
        default: {},
    },
    pricing: {
        amount: {
            type: Number,
            required: true,
            min: [0, "Price must be non-negative"],
        },
        currency: {
            type: String,
            trim: true,
            uppercase: true,
            maxlength: 6,
            default: "USD",
        },
        billingUnit: {
            type: String,
            enum: ["one_time", "hour", "day", "month"],
            default: "one_time",
        },
        negotiable: {
            type: Boolean,
            default: true,
        },
        securityDeposit: {
            type: Number,
            min: 0,
            default: 0,
        },
    },
    media: [{
        _id: false,
        url: { type: String, required: true },
        publicId: { type: String, default: "" },
        imageHash: { type: String, default: "" },
    }],
    location: {
        type: {
            type: String,
            enum: ["Point"],
            default: "Point",
        },
        coordinates: {
            type: [Number], // [longitude, latitude]
            default: [0, 0],
            validate: {
                validator(coords) {
                    if (!Array.isArray(coords) || coords.length !== 2) return false;
                    const [lng, lat] = coords;
                    return lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90;
                },
                message: "Location coordinates must be valid [lng, lat]",
            },
        },
        city: { type: String, trim: true, maxlength: 80, default: "" },
        neighborhood: { type: String, trim: true, maxlength: 80, default: "" },
        label: { type: String, trim: true, maxlength: 140, default: "" },
    },
    availability: {
        type: String,
        enum: ["active", "reserved", "sold", "rented", "paused"],
        default: "active",
        index: true,
    },
    moderationStatus: {
        type: String,
        enum: ["approved", "needs_review", "flagged_hidden"],
        default: "approved",
        index: true,
    },
    scamScore: {
        type: Number,
        default: 0,
        min: 0,
        max: 1,
    },
    savedBy: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
    }],
    savesCount: {
        type: Number,
        default: 0,
        min: 0,
    },
    viewsCount: {
        type: Number,
        default: 0,
        min: 0,
    },
}, {
    timestamps: true,
});

listingSchema.index({ location: "2dsphere" });
listingSchema.index({ availability: 1, moderationStatus: 1, listingType: 1, createdAt: -1 });
listingSchema.index({ title: "text", description: "text", category: "text", "location.city": "text" });

listingSchema.pre("validate", async function () {
    if (!this.slug || this.isModified("title")) {
        let baseSlug = slugify(this.title || "listing", { lower: true, strict: true }).slice(0, 48);
        if (!baseSlug) baseSlug = `item-${Date.now()}`;
        let candidate = baseSlug;
        let counter = 1;
        while (await mongoose.models.Listing?.findOne({ slug: candidate, _id: { $ne: this._id } }).select("_id").lean()) {
            candidate = `${baseSlug}-${counter++}`;
        }
        this.slug = candidate;
    }
});

listingSchema.plugin(softDelete);

module.exports = mongoose.models.Listing || mongoose.model("Listing", listingSchema);
