const Joi = require("joi");

const passwordRule = Joi.string().required().min(8).regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
    .message("Password must contain at least one uppercase letter, one lowercase letter, and one number");

// FIX B8: Role removed — users cannot self-assign roles (server assigns "user" by default)
exports.registerSchema = Joi.object({
    name: Joi.string().required().min(2).max(50),
    username: Joi.string().required().alphanum().min(3).max(30),
    email: Joi.string().email().required(),
    password: passwordRule
});

exports.loginSchema = Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().required()
});

exports.forgotPasswordSchema = Joi.object({
    email: Joi.string().email().required()
});

exports.resetPasswordSchema = Joi.object({
    email: Joi.string().email().required(),
    otp: Joi.string().trim().min(4).max(12).required(),
    newPassword: passwordRule
});

exports.changePasswordSchema = Joi.object({
    currentPassword: Joi.string().required(),
    newPassword: passwordRule
});

exports.updateProfileSchema = Joi.object({
    name: Joi.string().trim().min(2).max(50).optional(),
    username: Joi.string().trim().regex(/^[a-zA-Z0-9_]{3,30}$/).message("Username must be 3-30 alphanumeric/underscore characters").optional(),
    bio: Joi.string().allow("").max(300).optional(),
    avatar: Joi.string().allow("", null).max(500).optional(),
    banner: Joi.string().allow("", null).max(500).optional(),
    location: Joi.string().allow("").max(100).optional(),
    website: Joi.string().allow("").max(200).optional(),
    isPrivate: Joi.boolean().optional(),
    hasSetUsername: Joi.boolean().optional(),
    socials: Joi.object({
        twitter: Joi.string().allow("").max(100).optional(),
        instagram: Joi.string().allow("").max(100).optional(),
        github: Joi.string().allow("").max(100).optional(),
        linkedin: Joi.string().allow("").max(100).optional()
    }).optional()
});
