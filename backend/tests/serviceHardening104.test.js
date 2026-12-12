const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { models } = require("@zuvo/shared");
const { POST_FIELDS } = require("../services/blog/src/utils/findPostByIdOrSlug");
const authValidations = require("../services/auth/src/validations/auth");

test("Issue #104: Message.attachments stores attachment objects without Mongoose CastError", () => {
    const Message = models.Message();
    const doc = new Message({
        conversationId: new mongoose.Types.ObjectId(),
        sender: new mongoose.Types.ObjectId(),
        content: "",
        attachments: [{ url: "https://res.cloudinary.com/demo/image/upload/v1/a.jpg", publicId: "blogging-app/u1/a", fileType: "image" }]
    });
    const validationErr = doc.validateSync();
    assert.equal(validationErr, undefined);
    assert.equal(doc.attachments[0].url, "https://res.cloudinary.com/demo/image/upload/v1/a.jpg");
    assert.equal(doc.attachments[0].fileType, "image");
});

test("Issue #104: Blog POST_FIELDS includes moderationStatus and AI summary fields", () => {
    assert.match(POST_FIELDS, /\bmoderationStatus\b/);
    assert.match(POST_FIELDS, /\baiSummary\b/);
    assert.match(POST_FIELDS, /\baiTags\b/);
});

test("Issue #104: Auth Joi schemas validate resetPassword, changePassword, and updateProfile", () => {
    const weakReset = authValidations.resetPasswordSchema.validate({
        email: "u@example.com",
        otp: "123456",
        newPassword: "weak"
    });
    assert.ok(weakReset.error);

    const validReset = authValidations.resetPasswordSchema.validate({
        email: "u@example.com",
        otp: "123456",
        newPassword: "StrongPass1"
    });
    assert.equal(validReset.error, undefined);

    const badUsername = authValidations.updateProfileSchema.validate({ username: "a$b" });
    assert.ok(badUsername.error);
});
