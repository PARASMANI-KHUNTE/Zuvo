const express = require("express");
const router = express.Router();
const {
    register,
    login,
    logout,
    refreshToken,
    getMe,
    verifyEmail,
    forgotPassword,
    resetPassword,
    googleAuthSuccess,
    getInternalUser,
    getInternalUsers,
    searchInternalUsers,
    checkUsername,
    checkEmail,
    updateProfile,
    changePassword,
    deleteAccount,
    getPublicProfile,
    setupTwoFactor,
    verifyTwoFactor,
    disableTwoFactor,
    getAdminUsers,
    updateAdminUserStatus,
    updateAdminUserRole
} = require("../controllers/auth");
const passport = require("passport");
const { createState, isAllowedMobileRedirectUri } = require("../utils/oauthState");
const { registerSchema, loginSchema, forgotPasswordSchema, resetPasswordSchema, changePasswordSchema, updateProfileSchema, workspaceUpdateSchema, createPresetSchema, updatePresetSchema, themeUpdateSchema } = require("../validations/auth");
const { getWorkspace, updateWorkspace, createPreset, updatePreset, deletePreset, updateTheme, getCreatorInsights } = require("../controllers/workspace");
const { authenticate, authorize, validator, rateLimiter, logger, requireInternalToken } = require("@zuvo/shared");

/**
 * @openapi
 * /api/v1/auth/register:
 *   post:
 *     tags: [Auth]
 *     summary: Register a new user
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UserRegistration'
 *     responses:
 *       201:
 *         description: Registration successful, verification email sent
 */
router.post("/register", rateLimiter(900, 10), validator(registerSchema), register);

/**
 * @openapi
 * /api/v1/auth/login:
 *   post:
 *     tags: [Auth]
 *     summary: Authenticate user & get tokens
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UserLogin'
 *     responses:
 *       200:
 *         description: Login successful
 */
router.post("/login", rateLimiter(900, 20), validator(loginSchema), login);

/**
 * @openapi
 * /api/v1/auth/google:
 *   get:
 *     tags: [Auth]
 *     summary: Initiate Google OAuth flow
 *     parameters:
 *       - in: query
 *         name: mobile
 *         schema:
 *           type: boolean
 *         description: Set to true if initiating from the mobile app
 */
router.get("/google", (req, res, next) => {
    const isMobile = req.query.mobile === 'true';
    const clientRedirectUri = req.query.redirect_uri;

    if (clientRedirectUri !== undefined && !isAllowedMobileRedirectUri(clientRedirectUri)) {
        return res.status(400).json({ success: false, message: "Invalid redirect_uri" });
    }

    let state;
    try {
        state = createState({
            platform: isMobile ? 'mobile' : 'web',
            redirectUri: isMobile ? (clientRedirectUri || null) : null
        });
    } catch (err) {
        logger.error(`OAuth: Failed to create state: ${err.message}`);
        return res.status(500).json({ success: false, message: "OAuth configuration error" });
    }

    logger.info(`OAuth: Google flow started`);

    passport.authenticate("google", {
        scope: ["profile", "email"],
        state
    })(req, res, next);
});

/**
 * @openapi
 * /api/v1/auth/google/callback:
 *   get:
 *     tags: [Auth]
 *     summary: Google OAuth callback endpoint
 */
router.get("/google/callback", passport.authenticate("google", { session: false }), googleAuthSuccess);

/**
 * @openapi
 * /api/v1/auth/verify-email:
 *   get:
 *     tags: [Auth]
 *     summary: Verify email using token
 *     parameters:
 *       - in: query
 *         name: token
 *         required: true
 *         schema:
 *           type: string
 */
router.get("/verify-email", verifyEmail);

/**
 * @openapi
 * /api/v1/auth/forgot-password:
 *   post:
 *     tags: [Auth]
 *     summary: Send password reset OTP
 */
router.post("/forgot-password", rateLimiter(900, 5), validator(forgotPasswordSchema), forgotPassword);

/**
 * @openapi
 * /api/v1/auth/reset-password:
 *   post:
 *     tags: [Auth]
 *     summary: Reset password with OTP
 */
router.post("/reset-password", rateLimiter(900, 10), validator(resetPasswordSchema), resetPassword);

/**
 * @openapi
 * /api/v1/auth/logout:
 *   post:
 *     tags: [Auth]
 *     summary: Logout and invalidate tokens
 */
router.post("/logout", authenticate, logout);

/**
 * @openapi
 * /api/v1/auth/refresh-token:
 *   post:
 *     tags: [Auth]
 *     summary: Refresh access token
 */
router.post("/refresh-token", rateLimiter(900, 60), refreshToken);

/**
 * @openapi
 * /api/v1/auth/me:
 *   get:
 *     tags: [Auth]
 *     summary: Get current authenticated user
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Current user data
 */
router.get("/me", authenticate, rateLimiter(3600, 500), getMe);
router.get("/me/creator-insights", authenticate, rateLimiter(3600, 300), getCreatorInsights);
router.get("/workspace", authenticate, rateLimiter(3600, 500), getWorkspace);
router.put("/workspace", authenticate, rateLimiter(3600, 300), validator(workspaceUpdateSchema), updateWorkspace);
router.post("/presets", authenticate, rateLimiter(3600, 120), validator(createPresetSchema), createPreset);
router.put("/presets/:presetId", authenticate, rateLimiter(3600, 120), validator(updatePresetSchema), updatePreset);
router.delete("/presets/:presetId", authenticate, rateLimiter(3600, 120), deletePreset);
router.put("/theme", authenticate, rateLimiter(3600, 300), validator(themeUpdateSchema), updateTheme);
router.put("/profile", authenticate, rateLimiter(3600, 500), validator(updateProfileSchema), updateProfile);
router.delete("/profile", authenticate, rateLimiter(3600, 500), deleteAccount);
router.put("/change-password", authenticate, rateLimiter(3600, 500), validator(changePasswordSchema), changePassword);
router.post("/2fa/setup", authenticate, rateLimiter(900, 20), setupTwoFactor);
router.post("/2fa/verify", authenticate, rateLimiter(900, 30), verifyTwoFactor);
router.post("/2fa/disable", authenticate, rateLimiter(900, 30), disableTwoFactor);
router.get("/profile/:username", rateLimiter(3600, 500), getPublicProfile);

router.get("/check-username/:username", rateLimiter(60, 60), checkUsername);
router.get("/check-email/:email", rateLimiter(60, 30), checkEmail);

// Admin routes
router.get("/admin/users", authenticate, authorize("admin"), getAdminUsers);
router.patch("/admin/users/:id/status", authenticate, authorize("admin"), updateAdminUserStatus);
router.patch("/admin/users/:id/role", authenticate, authorize("admin"), updateAdminUserRole);

// Internal routes for service-to-service communication (shared secret required)
router.use("/internal", requireInternalToken);
router.get("/internal/user/:id", getInternalUser);
router.post("/internal/users", getInternalUsers);
router.get("/internal/users/search", searchInternalUsers);

module.exports = router;
