const mongoose = require("mongoose");
const slugify = require("slugify");
const softDelete = require("../softDelete");

const pollOptionSchema = new mongoose.Schema({
    id: { type: String, required: true, trim: true },
    text: { type: String, required: true, trim: true, maxlength: 100 },
    votesCount: { type: Number, default: 0, min: 0 },
}, { _id: false });

const pollSchema = new mongoose.Schema({
    question: { type: String, trim: true, maxlength: 200 },
    options: { type: [pollOptionSchema], default: undefined },
    expiresAt: { type: Date, default: null },
    allowMultiple: { type: Boolean, default: false },
    totalVotes: { type: Number, default: 0, min: 0 },
}, { _id: false });

const postSchema = new mongoose.Schema({
    postType: {
        type: String,
        enum: ["article", "micro", "thread", "poll", "repost"],
        default: "article",
        index: true
    },
    title: {
        type: String,
        required: [
            function () { return this.postType === "article"; },
            "Title is required for articles"
        ],
        trim: true,
        default: "",
        maxlength: [100, "Title cannot be more than 100 characters"]
    },
    slug: {
        type: String,
        unique: true,
        index: true
    },
    content: {
        type: String,
        required: [
            function () { return this.postType !== "repost"; },
            "Content is required"
        ],
        default: ""
    },
    author: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
    },
    authorType: {
        type: String,
        enum: ["user", "organization"],
        default: "user",
        index: true
    },
    organizationId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Organization",
        default: null,
        index: true
    },
    communityId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Community",
        default: null,
        index: true
    },
    postFlair: {
        type: String,
        trim: true,
        maxlength: 40,
        default: ""
    },
    isPinnedInCommunity: {
        type: Boolean,
        default: false
    },
    commentsLocked: {
        type: Boolean,
        default: false
    },
    removalRuleId: {
        type: String,
        default: null
    },
    removedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null
    },
    tags: [String],
    media: [{
        url: {
            type: String,
            required: true
        },
        type: {
            type: String,
            enum: ["image", "video", "audio", "document"],
            required: true
        },
        publicId: {
            type: String,
            required: true
        }
    }],
    // Thread support
    threadRootId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Post",
        default: null,
        index: true
    },
    threadParentId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Post",
        default: null
    },
    threadOrder: {
        type: Number,
        default: 0
    },
    // Repost / Quote support
    repostOfPostId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Post",
        default: null
    },
    quotedPostId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Post",
        default: null
    },
    repostsCount: {
        type: Number,
        default: 0,
        min: 0
    },
    // Poll support
    poll: {
        type: pollSchema,
        default: undefined
    },
    status: {
        type: String,
        enum: ["draft", "published"],
        default: "draft"
    },
    likesCount: {
        type: Number,
        default: 0
    },
    commentsCount: {
        type: Number,
        default: 0
    },
    aiSummary: {
        type: String,
        default: ""
    },
    aiTags: [String],
    moderationStatus: {
        type: String,
        enum: ["approved", "needs_review", "flagged_hidden"],
        default: "approved",
        index: true
    },
    moderationScore: {
        type: Number,
        default: 0
    }
}, {
    timestamps: true
});

postSchema.index({ status: 1, isDeleted: 1, moderationStatus: 1, createdAt: -1 });
postSchema.index({ communityId: 1, isPinnedInCommunity: -1, createdAt: -1 });
postSchema.index({ author: 1, status: 1, createdAt: -1 });
postSchema.index({ title: "text", content: "text", tags: "text" });

// Create post slug from title or opening content words before saving
postSchema.pre("validate", async function () {
    const needsSlug = !this.slug || this.isModified("title") || (!this.title && this.isModified("content"));
    if (needsSlug) {
        const seedSource = (this.title && this.title.trim())
            ? this.title
            : (this.content || this.poll?.question || "")
                .trim()
                .split(/\s+/)
                .slice(0, 7)
                .join(" ");
        let baseSlug = slugify(seedSource, { lower: true, strict: true }).slice(0, 64);
        if (!baseSlug) {
            baseSlug = `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        }
        let slug = baseSlug;
        let counter = 1;
        while (await mongoose.models.Post?.findOne({ slug, _id: { $ne: this._id } }).select("_id").lean()) {
            slug = `${baseSlug}-${counter}`;
            counter++;
        }
        this.slug = slug;
    }
});

postSchema.plugin(softDelete);

postSchema.index({ author: 1 });
postSchema.index({ tags: 1 });
postSchema.index({ status: 1, createdAt: -1 });
postSchema.index({ likesCount: -1, createdAt: -1 });

module.exports = mongoose.models.Post || mongoose.model("Post", postSchema);
