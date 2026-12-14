const mongoose = require("mongoose");

const recommendationSchema = new mongoose.Schema({
    recipientId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    authorId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true
    },
    relationship: {
        type: String,
        trim: true,
        maxlength: 80,
        default: "Colleague"
    },
    content: {
        type: String,
        required: [true, "Recommendation content is required"],
        trim: true,
        minlength: 10,
        maxlength: 1000
    }
}, {
    timestamps: true
});

recommendationSchema.index({ recipientId: 1, authorId: 1 }, { unique: true });

module.exports = mongoose.models.Recommendation || mongoose.model("Recommendation", recommendationSchema);
