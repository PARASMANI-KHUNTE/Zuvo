const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { asyncHandler, MessageBus, logger, models, audit, workspaceManifest, escapeRegex } = require("@zuvo/shared");
const { evaluateAuthRisk } = require("../utils/fraudRisk");
const { parseState, DEFAULT_MOBILE_REDIRECT_URI } = require("../utils/oauthState");
const { generateTotpSecret, verifyTotpCode, buildOtpAuthUri } = require("../utils/totp");
const User = models.User();

const withQuery = (baseUri, query) => `${baseUri}${baseUri.includes("?") ? "&" : "?"}${query}`;

const buildRefreshCookieOptions = () => ({
    expires: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "strict" : "lax",
    path: "/"
});

// Native clients (Expo/React Native) cannot hold httpOnly cookies, so they ask
// for the refresh token in the response body instead. Web clients keep the
// httpOnly cookie only, so the refresh token never lands in JS-readable storage.
const isMobileClient = (req) =>
    String(req.get("x-client-platform") || req.body?.clientPlatform || "").toLowerCase() === "mobile";

/**
 * @desc    Generate tokens and send in response
 */
const sendTokenResponse = async (user, statusCode, res, req) => {
    const accessToken = user.generateAccessToken();
    const refreshToken = user.generateRefreshToken();
    const tokenHash = user.hashToken(refreshToken);

    // Hash and store refresh token with metadata
    const userWithTokens = await User.findById(user._id).select("+refreshTokens");

    // Prune revoked/stale sessions (> 7d) before enforcing max 5 active sessions
    const sessionCutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    userWithTokens.refreshTokens = (userWithTokens.refreshTokens || []).filter((t) => {
        if (t.revoked) return false;
        const createdMs = new Date(t.createdAt || Date.now()).getTime();
        return createdMs >= sessionCutoff;
    });
    if (userWithTokens.refreshTokens.length >= 5) {
        userWithTokens.refreshTokens.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        userWithTokens.refreshTokens.splice(0, userWithTokens.refreshTokens.length - 4);
    }

    userWithTokens.refreshTokens.push({
        tokenHash,
        ip: req.ip,
        userAgent: req.get("user-agent") || "unknown"
    });

    await userWithTokens.save({ validateBeforeSave: false });

    res
        .status(statusCode)
        .cookie("refreshToken", refreshToken, buildRefreshCookieOptions())
        .json({
            success: true,
            accessToken,
            ...(isMobileClient(req) ? { refreshToken } : {}),
            user: {
                id: user._id,
                _id: user._id,
                name: user.name,
                email: user.email,
                username: user.username,
                role: user.role,
                avatar: user.avatar,
                twoFactorEnabled: Boolean(user.twoFactorEnabled),
                accountStatus: user.accountStatus || "active",
                hasSetUsername: user.hasSetUsername,
                workspaceConfig: workspaceManifest.normalizeWorkspaceConfig(user.workspaceConfig),
                savedPresets: Array.isArray(user.savedPresets) ? user.savedPresets : [],
                uiPreferences: {
                    theme: workspaceManifest.normalizeThemeConfig(user.uiPreferences?.theme)
                }
            }
        });
};

// @route   GET /api/v1/auth/internal/users/search
exports.searchInternalUsers = asyncHandler(async (req, res, next) => {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const parsedLimit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 10, 1), 50);
    const parsedSkip = Math.max(Number.parseInt(req.query.skip, 10) || 0, 0);

    const safeQ = q ? escapeRegex(q) : "";
    const query = safeQ
        ? {
            $or: [
                { name: { $regex: safeQ, $options: "i" } },
                { username: { $regex: safeQ, $options: "i" } }
            ]
        }
        : {};

    // Apply exclusions if provided
    const { exclude } = req.query;
    if (typeof exclude === "string" && exclude) {
        const excludeIds = exclude.split(",").filter(id => /^[0-9a-fA-F]{24}$/.test(id));
        if (excludeIds.length > 0) {
            query._id = { $nin: excludeIds };
        }
    }

    const users = await User.find(query)
        .limit(parsedLimit)
        .skip(parsedSkip)
        .select("name username avatar")
        .lean();

    res.status(200).json({
        success: true,
        data: users.map(user => ({
            id: user._id,
            name: user.name,
            username: user.username,
            avatar: user.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user.username}`
        }))
    });
});

// @route   POST /api/v1/auth/register
exports.register = asyncHandler(async (req, res, next) => {
    const { name, password } = req.body;
    const email = String(req.body.email || "").trim().toLowerCase();
    const username = String(req.body.username || "").trim().toLowerCase();

    const risk = await evaluateAuthRisk(email, req);
    if (risk.action === "block") {
        logger.warn(`Blocked high-risk registration for ${email} (${(risk.reasons || []).join(",")})`);
        return res.status(403).json({ success: false, message: "Registration blocked due to suspicious activity" });
    }

    // SEAT LIMIT: Max 3 users
    // const userCount = await User.countDocuments();
    // if (userCount >= 3) {
    //     return res.status(403).json({ success: false, message: "User seat limit reached (Max 3). Contact administrator." });
    // }

    const userExists = await User.findOne({ $or: [{ email }, { username }] }).select('_id').lean();
    if (userExists) {
        return res.status(400).json({ success: false, message: "User already exists" });
    }

    const verificationToken = crypto.randomBytes(32).toString("hex");
    const user = await User.create({
        name,
        email,
        username,
        password,
        verificationToken
    });

    try {
        await MessageBus.publish("zuvo_tasks", {
            type: "EMAIL_SEND",
            emailType: "VERIFICATION",
            to: user.email,
            data: { token: verificationToken }
        });
        res.status(201).json({ success: true, message: "Registration successful. Verification email is being sent." });
    } catch (err) {
        logger.error(`Failed to publish verification email: ${err.message}`);
        res.status(201).json({ success: true, message: "Registration successful, but verification system is temporarily busy." });
    }
});

// @route   POST /api/v1/auth/login
exports.login = asyncHandler(async (req, res, next) => {
    const email = String(req.body.email || "").trim().toLowerCase();
    const { password } = req.body;
    if (!email || !password) {
        return res.status(400).json({ success: false, message: "Please provide an email and password" });
    }

    const risk = await evaluateAuthRisk(email, req);
    if (risk.action === "block") {
        logger.warn(`Blocked high-risk login for ${email} (${(risk.reasons || []).join(",")})`);
        return res.status(403).json({ success: false, message: "Login temporarily blocked due to suspicious activity" });
    }

    // Include all states during login to allow reactivation
    const user = await User.findOne({ email }).select("+password +twoFactorSecret").setOptions({ includeAllStates: true });
    if (!user) {
        return res.status(401).json({ success: false, message: "Invalid credentials" });
    }

    // Check if account is deleted permanently
    if (user.accountStatus === "deleted") {
        return res.status(403).json({ success: false, message: "Account has been permanently deleted" });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
        return res.status(401).json({ success: false, message: "Invalid credentials" });
    }

    if (user.twoFactorEnabled && user.twoFactorSecret) {
        const twoFactorCode = String(req.body.twoFactorCode || "").trim();
        if (!twoFactorCode) {
            return res.status(200).json({
                success: false,
                twoFactorRequired: true,
                message: "Two-factor authentication code required",
            });
        }
        if (!verifyTotpCode(user.twoFactorSecret, twoFactorCode)) {
            return res.status(401).json({
                success: false,
                twoFactorRequired: true,
                message: "Invalid two-factor authentication code",
            });
        }
    }

    // Handle reactivation/state transition
    if (user.accountStatus === "deactivated" || user.accountStatus === "pending_deletion") {
        user.accountStatus = "active";
        user.deletionScheduledAt = null;
        await user.save();
    }

    // if (process.env.NODE_ENV !== "development" && !user.isVerified) {
    //     return res.status(403).json({ success: false, message: "Account not verified. Please check your email.", unverified: true });
    // }

    await sendTokenResponse(user, 200, res, req);
});

// @route   POST /api/v1/auth/logout
exports.logout = asyncHandler(async (req, res, next) => {
    const refreshToken = req.cookies?.refreshToken || (isMobileClient(req) ? req.body?.refreshToken : null);
    if (refreshToken) {
        const userId = req.user?._id || req.user?.id;
        const user = userId ? await User.findById(userId).select("+refreshTokens") : null;
        if (user) {
            const tokenHash = user.hashToken(refreshToken);
            const tokenRecord = user.refreshTokens.find(t => t.tokenHash === tokenHash);
            if (tokenRecord) {
                tokenRecord.revoked = true;
                // Explicitly expire rotation grace window on logout
                tokenRecord.lastUsed = new Date(0);
                await user.save({ validateBeforeSave: false });
            }
        }
    }

    res.cookie("refreshToken", "none", {
        ...buildRefreshCookieOptions(),
        expires: new Date(Date.now() + 10 * 1000),
    });

    res.status(200).json({ success: true, message: "Logged out successfully" });
});

// @route   POST /api/v1/auth/refresh-token
exports.refreshToken = asyncHandler(async (req, res, next) => {
    const refreshToken = req.cookies?.refreshToken || (isMobileClient(req) ? req.body?.refreshToken : null);
    logger.info(`refreshToken: Attempting refresh. Cookie present: ${!!req.cookies?.refreshToken}, body present: ${!!req.body?.refreshToken}`);

    if (!refreshToken) {
        return res.status(401).json({ success: false, message: "No refresh token provided" });
    }

    let decoded;
    try {
        decoded = jwt.verify(refreshToken, process.env.REFRESH_TOKEN_SECRET);
        logger.info(`refreshToken: JWT verified for user: ${decoded._id}`);
    } catch (err) {
        logger.warn(`refreshToken: JWT verification failed: ${err.message}`);
        return res.status(401).json({ success: false, message: "Invalid or expired token" });
    }

    const user = await User.findById(decoded._id).select("+refreshTokens");
    if (!user) {
        return res.status(401).json({ success: false, message: "User no longer exists" });
    }

    const tokenHash = user.hashToken(refreshToken);
    const tokenRecord = user.refreshTokens.find(t => t.tokenHash === tokenHash);

    if (tokenRecord && tokenRecord.revoked) {
        const graceWindow = 15000; // 15s
        const timeSinceUsed = Date.now() - new Date(tokenRecord.lastUsed || tokenRecord.updatedAt || tokenRecord.createdAt).getTime();

        if (timeSinceUsed > graceWindow) {
            logger.warn(`REPLAY ATTACK for user ${user._id} (${timeSinceUsed}ms)`);
            user.refreshTokens.forEach(t => t.revoked = true);
            await user.save({ validateBeforeSave: false });

            res.cookie("refreshToken", "none", {
                ...buildRefreshCookieOptions(),
                expires: new Date(Date.now() + 10 * 1000),
            });
            return res.status(401).json({ success: false, message: "Security lockout triggered" });
        }
        logger.info(`Grace period refresh allowed for ${user._id}`);
    }

    if (!tokenRecord) {
        return res.status(401).json({ success: false, message: "Token not found" });
    }

    try {
        tokenRecord.revoked = true;
        tokenRecord.lastUsed = Date.now();
        await user.save({ validateBeforeSave: false });
    } catch (err) {
        if (err.name === 'VersionError') return res.status(409).json({ success: false, message: "Concurrent refresh" });
        throw err;
    }

    await sendTokenResponse(user, 200, res, req);
});

// @route   GET /api/v1/auth/verify-email
exports.verifyEmail = asyncHandler(async (req, res, next) => {
    const { token } = req.query;
    if (typeof token !== "string" || !token.trim()) {
        return res.status(400).json({ success: false, message: "Invalid token" });
    }
    const user = await User.findOne({ verificationToken: token.trim() });
    if (!user) return res.status(400).json({ success: false, message: "Invalid token" });

    user.isVerified = true;
    user.verificationToken = undefined;
    await user.save({ validateBeforeSave: false });
    res.status(200).json({ success: true, message: "Email verified" });
});

// @route   POST /api/v1/auth/forgot-password
exports.forgotPassword = asyncHandler(async (req, res, next) => {
    const { email } = req.body || {};
    if (typeof email !== "string" || !email.trim()) {
        return res.status(400).json({ success: false, message: "Valid email is required" });
    }
    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user) {
        // Return generic 200 to prevent account enumeration
        return res.status(200).json({ success: true, message: "If an account exists with that email, an OTP has been sent." });
    }

    const otp = crypto.randomInt(100000, 999999).toString();
    user.resetPasswordHash = user.hashToken(otp);
    user.resetPasswordExpires = Date.now() + 10 * 60 * 1000;
    user.otpAttempts = 0;
    user.otpLockedUntil = undefined;
    await user.save({ validateBeforeSave: false });

    try {
        await MessageBus.publish("zuvo_tasks", {
            type: "EMAIL_SEND",
            emailType: "OTP",
            to: user.email,
            data: { otp }
        });
        res.status(200).json({ success: true, message: "OTP sent" });
    } catch (err) {
        res.status(500).json({ success: false, message: "Email failed" });
    }
});

// @route   POST /api/v1/auth/reset-password
exports.resetPassword = asyncHandler(async (req, res, next) => {
    const { email, otp, newPassword } = req.body || {};
    if (typeof email !== "string" || typeof otp !== "string" || typeof newPassword !== "string") {
        return res.status(400).json({ success: false, message: "Email, OTP, and new password are required" });
    }
    const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+resetPasswordHash +otpAttempts +otpLockedUntil +refreshTokens");
    if (!user || !user.resetPasswordExpires || user.resetPasswordExpires < Date.now()) {
        return res.status(400).json({ success: false, message: "OTP expired" });
    }

    if (user.otpLockedUntil && user.otpLockedUntil > Date.now()) {
        const remaining = Math.ceil((user.otpLockedUntil - Date.now()) / 1000);
        return res.status(429).json({ success: false, message: `Too many attempts. Try again in ${remaining} seconds.` });
    }

    const expectedHash = Buffer.from(String(user.resetPasswordHash || ""), "utf8");
    const providedHash = Buffer.from(String(user.hashToken(otp)), "utf8");
    const otpMatches =
        expectedHash.length > 0 &&
        expectedHash.length === providedHash.length &&
        crypto.timingSafeEqual(expectedHash, providedHash);

    if (!otpMatches) {
        const updatedUser = await User.findByIdAndUpdate(
            user._id,
            { $inc: { otpAttempts: 1 } },
            { new: true, select: "+otpAttempts" }
        );
        if ((updatedUser?.otpAttempts || 0) >= 5) {
            await User.updateOne(
                { _id: user._id },
                { $set: { otpLockedUntil: Date.now() + 15 * 60 * 1000, otpAttempts: 0 } }
            );
        }
        return res.status(400).json({ success: false, message: "Invalid OTP" });
    }

    user.password = newPassword;
    user.resetPasswordHash = undefined;
    user.resetPasswordExpires = undefined;
    user.otpAttempts = 0;
    user.otpLockedUntil = undefined;
    if (Array.isArray(user.refreshTokens)) {
        user.refreshTokens.forEach(t => { t.revoked = true; });
    }
    await user.save();
    res.status(200).json({ success: true, message: "Reset successful" });
});

exports.googleAuthSuccess = asyncHandler(async (req, res, next) => {
    // State is HMAC-signed by /google; reject anything else before using it.
    const state = parseState(req.query.state);
    if (!state.valid) {
        logger.warn("googleAuthSuccess: Invalid OAuth state");
        return res.status(400).json({ success: false, message: "Invalid OAuth state" });
    }

    const isMobile = state.platform === 'mobile';
    const mobileCallback = state.redirect_uri || DEFAULT_MOBILE_REDIRECT_URI;
    const errorRedirect = (reason) => isMobile
        ? withQuery(mobileCallback, `error=${reason}`)
        : `${process.env.CORS_ORIGIN}/auth/login?error=${reason}`;

    if (!req.user) {
        logger.warn("googleAuthSuccess: No user found in request");
        return res.redirect(errorRedirect('oauth_failed'));
    }

    logger.info(`googleAuthSuccess: OAuth successful for user: ${req.user._id}`);

    try {
        const accessToken = req.user.generateAccessToken();
        const refreshToken = req.user.generateRefreshToken();
        const tokenHash = req.user.hashToken(refreshToken);

        const userWithTokens = await User.findById(req.user._id).select("+refreshTokens").setOptions({ includeAllStates: true });
        if (!userWithTokens) {
            logger.warn(`googleAuthSuccess: User record not found for ID: ${req.user._id}`);
            return res.redirect(errorRedirect('user_not_found'));
        }

        const sessionCutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
        userWithTokens.refreshTokens = (userWithTokens.refreshTokens || []).filter((t) => {
            if (t.revoked) return false;
            return new Date(t.createdAt || Date.now()).getTime() >= sessionCutoff;
        });
        if (userWithTokens.refreshTokens.length >= 5) {
            userWithTokens.refreshTokens.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
            userWithTokens.refreshTokens.splice(0, userWithTokens.refreshTokens.length - 4);
        }
        userWithTokens.refreshTokens.push({ tokenHash, ip: req.ip, userAgent: req.get("user-agent") || "unknown" });
        await userWithTokens.save({ validateBeforeSave: false });
        logger.info(`googleAuthSuccess: Tokens generated and saved for user: ${req.user._id}`);

        // For Web
        res.cookie("refreshToken", refreshToken, buildRefreshCookieOptions());

        if (isMobile) {
            logger.info("googleAuthSuccess: Redirecting mobile user to callback URI");
            return res.redirect(
                withQuery(mobileCallback, `token=${encodeURIComponent(accessToken)}&refreshToken=${encodeURIComponent(refreshToken)}`)
            );
        }

        logger.info(`googleAuthSuccess: Redirecting web user to CORS_ORIGIN callback`);
        res.redirect(`${process.env.CORS_ORIGIN}/auth/callback`);
    } catch (error) {
        logger.error(`googleAuthSuccess Error: ${error.message}`, error);
        res.redirect(errorRedirect('server_error'));
    }
});

// @route   GET /api/v1/auth/me
exports.getMe = asyncHandler(async (req, res, next) => {
    logger.info(`getMe: ID: ${req.user?._id || req.user?.id}`);
    const user = await User.findById(req.user?._id || req.user?.id)
        .select('-refreshTokens -verificationToken -resetPasswordHash -otpAttempts -otpLockedUntil -deletionScheduledAt -resetPasswordExpires -googleId -twoFactorSecret -twoFactorPendingSecret')
        .lean();
    res.status(200).json({
        success: true,
        data: user
            ? {
                ...user,
                id: user._id,
                workspaceConfig: workspaceManifest.normalizeWorkspaceConfig(user.workspaceConfig),
                savedPresets: Array.isArray(user.savedPresets) ? user.savedPresets : [],
                uiPreferences: {
                    ...(user.uiPreferences || {}),
                    theme: workspaceManifest.normalizeThemeConfig(user.uiPreferences?.theme)
                }
            }
            : null
    });
});

// @route   PUT /api/v1/auth/profile
exports.updateProfile = asyncHandler(async (req, res, next) => {
    logger.info(`updateProfile: Attempting update for user: ${req.user.id || req.user._id}`);
    const allowedFields = [
        "name",
        "bio",
        "avatar",
        "banner",
        "location",
        "website",
        "isPrivate",
        "socials",
        "username",
        "hasSetUsername",
        "accountMode",
        "professionalProfile"
    ];
    const updates = {};
    for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
            updates[field] = req.body[field];
        }
    }

    const user = await User.findByIdAndUpdate(req.user.id || req.user._id, updates, {
        new: true,
        runValidators: true
    }).select("-refreshTokens -verificationToken -resetPasswordHash -otpAttempts -otpLockedUntil -deletionScheduledAt -resetPasswordExpires -googleId -password");

    if (!user) {
        logger.warn(`updateProfile: User not found: ${req.user.id || req.user._id}`);
        return res.status(404).json({ success: false, message: "User not found" });
    }

    res.status(200).json({ success: true, data: user });
});

// @route   POST /api/v1/auth/2fa/setup
exports.setupTwoFactor = asyncHandler(async (req, res) => {
    const userId = req.user?._id || req.user?.id;
    const user = await User.findById(userId).select("+twoFactorSecret +twoFactorPendingSecret");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    if (user.twoFactorEnabled) {
        return res.status(400).json({ success: false, message: "Two-factor authentication is already enabled" });
    }

    const secret = generateTotpSecret();
    user.twoFactorPendingSecret = secret;
    await user.save({ validateBeforeSave: false });

    const otpauthUrl = buildOtpAuthUri({
        issuer: "Zuvo",
        accountName: user.email || user.username || String(user._id),
        secret,
    });

    res.status(200).json({
        success: true,
        data: { secret, otpauthUrl },
    });
});

// @route   POST /api/v1/auth/2fa/verify
exports.verifyTwoFactor = asyncHandler(async (req, res) => {
    const userId = req.user?._id || req.user?.id;
    const code = String(req.body?.code || "").trim();
    const user = await User.findById(userId).select("+twoFactorSecret +twoFactorPendingSecret");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    if (!user.twoFactorPendingSecret) {
        return res.status(400).json({ success: false, message: "No pending 2FA setup found. Start setup first." });
    }
    if (!verifyTotpCode(user.twoFactorPendingSecret, code)) {
        return res.status(400).json({ success: false, message: "Invalid 6-digit authenticator code" });
    }

    user.twoFactorSecret = user.twoFactorPendingSecret;
    user.twoFactorPendingSecret = undefined;
    user.twoFactorEnabled = true;
    await user.save({ validateBeforeSave: false });

    res.status(200).json({
        success: true,
        message: "Two-factor authentication enabled",
        data: { twoFactorEnabled: true },
    });
});

// @route   POST /api/v1/auth/2fa/disable
exports.disableTwoFactor = asyncHandler(async (req, res) => {
    const userId = req.user?._id || req.user?.id;
    const code = String(req.body?.code || "").trim();
    const user = await User.findById(userId).select("+twoFactorSecret +twoFactorPendingSecret");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    if (!user.twoFactorEnabled || !user.twoFactorSecret) {
        return res.status(400).json({ success: false, message: "Two-factor authentication is not enabled" });
    }
    if (!verifyTotpCode(user.twoFactorSecret, code)) {
        return res.status(400).json({ success: false, message: "Invalid 6-digit authenticator code" });
    }

    user.twoFactorEnabled = false;
    user.twoFactorSecret = undefined;
    user.twoFactorPendingSecret = undefined;
    await user.save({ validateBeforeSave: false });

    res.status(200).json({
        success: true,
        message: "Two-factor authentication disabled",
        data: { twoFactorEnabled: false },
    });
});

// @route   GET /api/v1/auth/profile/:username
exports.getPublicProfile = asyncHandler(async (req, res, next) => {
    const user = await User.findOne({ username: req.params.username.toLowerCase() })
        .select('-email -refreshTokens -verificationToken -resetPasswordHash -otpAttempts -otpLockedUntil -deletionScheduledAt -accountStatus -resetPasswordExpires -googleId -password')
        .lean();
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    res.status(200).json({ success: true, data: user });
});

// @route   POST /api/v1/auth/2fa/setup
exports.setupTwoFactor = asyncHandler(async (req, res) => {
    const userId = req.user?._id || req.user?.id;
    const user = await User.findById(userId).select("+twoFactorSecret +twoFactorPendingSecret");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    if (user.twoFactorEnabled) {
        return res.status(400).json({ success: false, message: "Two-factor authentication is already enabled" });
    }

    const secret = generateTotpSecret();
    user.twoFactorPendingSecret = secret;
    await user.save({ validateBeforeSave: false });

    const otpauthUrl = buildOtpAuthUri({
        issuer: "Zuvo",
        accountName: user.email || user.username || String(user._id),
        secret,
    });

    res.status(200).json({
        success: true,
        data: { secret, otpauthUrl },
    });
});

// @route   POST /api/v1/auth/2fa/verify
exports.verifyTwoFactor = asyncHandler(async (req, res) => {
    const userId = req.user?._id || req.user?.id;
    const code = String(req.body?.code || "").trim();
    const user = await User.findById(userId).select("+twoFactorSecret +twoFactorPendingSecret");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    if (!user.twoFactorPendingSecret) {
        return res.status(400).json({ success: false, message: "No pending 2FA setup found. Start setup first." });
    }
    if (!verifyTotpCode(user.twoFactorPendingSecret, code)) {
        return res.status(400).json({ success: false, message: "Invalid 6-digit authenticator code" });
    }

    user.twoFactorSecret = user.twoFactorPendingSecret;
    user.twoFactorPendingSecret = undefined;
    user.twoFactorEnabled = true;
    await user.save({ validateBeforeSave: false });

    res.status(200).json({
        success: true,
        message: "Two-factor authentication enabled",
        data: { twoFactorEnabled: true },
    });
});

// @route   POST /api/v1/auth/2fa/disable
exports.disableTwoFactor = asyncHandler(async (req, res) => {
    const userId = req.user?._id || req.user?.id;
    const code = String(req.body?.code || "").trim();
    const user = await User.findById(userId).select("+twoFactorSecret +twoFactorPendingSecret");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    if (!user.twoFactorEnabled || !user.twoFactorSecret) {
        return res.status(400).json({ success: false, message: "Two-factor authentication is not enabled" });
    }
    if (!verifyTotpCode(user.twoFactorSecret, code)) {
        return res.status(400).json({ success: false, message: "Invalid 6-digit authenticator code" });
    }

    user.twoFactorEnabled = false;
    user.twoFactorSecret = undefined;
    user.twoFactorPendingSecret = undefined;
    await user.save({ validateBeforeSave: false });

    res.status(200).json({
        success: true,
        message: "Two-factor authentication disabled",
        data: { twoFactorEnabled: false },
    });
});

// @route   GET /api/v1/auth/internal/user/:id
exports.getInternalUser = asyncHandler(async (req, res, next) => {
    const user = await User.findById(req.params.id).select('-refreshTokens -verificationToken -resetPasswordHash -password -otpAttempts -otpLockedUntil').lean();
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    res.status(200).json({ success: true, data: user });
});

// @route   POST /api/v1/auth/2fa/setup
exports.setupTwoFactor = asyncHandler(async (req, res) => {
    const userId = req.user?._id || req.user?.id;
    const user = await User.findById(userId).select("+twoFactorSecret +twoFactorPendingSecret");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    if (user.twoFactorEnabled) {
        return res.status(400).json({ success: false, message: "Two-factor authentication is already enabled" });
    }

    const secret = generateTotpSecret();
    user.twoFactorPendingSecret = secret;
    await user.save({ validateBeforeSave: false });

    const otpauthUrl = buildOtpAuthUri({
        issuer: "Zuvo",
        accountName: user.email || user.username || String(user._id),
        secret,
    });

    res.status(200).json({
        success: true,
        data: { secret, otpauthUrl },
    });
});

// @route   POST /api/v1/auth/2fa/verify
exports.verifyTwoFactor = asyncHandler(async (req, res) => {
    const userId = req.user?._id || req.user?.id;
    const code = String(req.body?.code || "").trim();
    const user = await User.findById(userId).select("+twoFactorSecret +twoFactorPendingSecret");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    if (!user.twoFactorPendingSecret) {
        return res.status(400).json({ success: false, message: "No pending 2FA setup found. Start setup first." });
    }
    if (!verifyTotpCode(user.twoFactorPendingSecret, code)) {
        return res.status(400).json({ success: false, message: "Invalid 6-digit authenticator code" });
    }

    user.twoFactorSecret = user.twoFactorPendingSecret;
    user.twoFactorPendingSecret = undefined;
    user.twoFactorEnabled = true;
    await user.save({ validateBeforeSave: false });

    res.status(200).json({
        success: true,
        message: "Two-factor authentication enabled",
        data: { twoFactorEnabled: true },
    });
});

// @route   POST /api/v1/auth/2fa/disable
exports.disableTwoFactor = asyncHandler(async (req, res) => {
    const userId = req.user?._id || req.user?.id;
    const code = String(req.body?.code || "").trim();
    const user = await User.findById(userId).select("+twoFactorSecret +twoFactorPendingSecret");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    if (!user.twoFactorEnabled || !user.twoFactorSecret) {
        return res.status(400).json({ success: false, message: "Two-factor authentication is not enabled" });
    }
    if (!verifyTotpCode(user.twoFactorSecret, code)) {
        return res.status(400).json({ success: false, message: "Invalid 6-digit authenticator code" });
    }

    user.twoFactorEnabled = false;
    user.twoFactorSecret = undefined;
    user.twoFactorPendingSecret = undefined;
    await user.save({ validateBeforeSave: false });

    res.status(200).json({
        success: true,
        message: "Two-factor authentication disabled",
        data: { twoFactorEnabled: false },
    });
});

// @route   GET /api/v1/auth/check-username/:username
exports.checkUsername = asyncHandler(async (req, res, next) => {
    const user = await User.findOne({ username: req.params.username.toLowerCase() }).select('_id').lean();
    res.status(200).json({ success: true, available: !user });
});

// @route   POST /api/v1/auth/internal/users
exports.getInternalUsers = asyncHandler(async (req, res, next) => {
    const { ids } = req.body;
    if (!ids || !Array.isArray(ids)) {
        return res.status(400).json({ success: false, message: "ids array is required" });
    }
    const validIds = ids.map(String).filter(id => /^[0-9a-fA-F]{24}$/.test(id)).slice(0, 100);
    if (validIds.length === 0) {
        return res.status(200).json({ success: true, data: [] });
    }

    const users = await User.find({ _id: { $in: validIds } }).select("name username avatar").lean();
    res.status(200).json({ success: true, data: users });
});

// @route   GET /api/v1/auth/check-email/:email
exports.checkEmail = asyncHandler(async (req, res, next) => {
    const user = await User.findOne({ email: req.params.email.toLowerCase() }).select('_id').lean();
    res.status(200).json({ success: true, available: !user });
});

// @route   PUT /api/v1/auth/change-password
exports.changePassword = asyncHandler(async (req, res, next) => {
    const { currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user.id || req.user._id).select('+password +refreshTokens');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (!user.password) {
        return res.status(400).json({ success: false, message: 'Password login is not configured for this OAuth account' });
    }
    if (!(await user.comparePassword(currentPassword))) {
        return res.status(401).json({ success: false, message: 'Invalid current password' });
    }
    user.password = newPassword;
    if (Array.isArray(user.refreshTokens)) {
        user.refreshTokens.forEach(t => { t.revoked = true; });
    }
    await user.save();
    await audit.logAudit({
        userId: user._id,
        action: "PASSWORD_CHANGE",
        resource: "User",
        resourceId: user._id,
        ip: req.ip,
        userAgent: req.get("user-agent"),
        requestId: req.requestId
    });
    res.status(200).json({ success: true, message: 'Password changed' });
});

/**
 * @desc    Delete user account (Soft Delete with GDPR event)
 * @route   DELETE /api/v1/auth/profile
 * @access  Private
 */
exports.deleteAccount = asyncHandler(async (req, res, next) => {
    const userId = req.user.id || req.user._id;
    const user = await User.findById(userId);

    if (!user) {
        return res.status(404).json({ success: false, message: "User not found" });
    }

    // 1. Soft delete / schedule deletion before emitting scrub event
    await user.scheduleDeletion();

    // 2. Publish GDPR deletion event
    try {
        await MessageBus.publish("zuvo_tasks", {
            type: "GDPR_USER_DELETE",
            userId: userId
        });
    } catch (err) {
        logger.error(`Failed to publish GDPR delete event for user ${userId}: ${err.message}`);
        return res.status(500).json({ success: false, message: "Failed to initiate account deletion. Please try again." });
    }
    await audit.logAudit({
        userId: user._id,
        action: "ACCOUNT_DELETE",
        resource: "User",
        resourceId: user._id,
        ip: req.ip,
        userAgent: req.get("user-agent"),
        requestId: req.requestId
    });

    // 3. Clear tokens
    res.cookie("refreshToken", "none", {
        ...buildRefreshCookieOptions(),
        expires: new Date(Date.now() + 10 * 1000),
    });

    res.status(200).json({
        success: true,
        message: "Account marked for deletion. Data will be scrubbed within 30 days."
    });
});

// @route   GET /api/v1/auth/admin/users
// @access  Admin
exports.getAdminUsers = asyncHandler(async (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);
    const skip = (page - 1) * limit;
    const q = (req.query.q || "").trim();
    const filter = {};
    if (q) {
        const safeQ = escapeRegex(q);
        filter.$or = [
            { name: { $regex: safeQ, $options: "i" } },
            { username: { $regex: safeQ, $options: "i" } },
            { email: { $regex: safeQ, $options: "i" } }
        ];
    }
    if (req.query.role) filter.role = String(req.query.role);
    if (req.query.accountStatus) filter.accountStatus = String(req.query.accountStatus);

    const [users, total] = await Promise.all([
        User.find(filter)
            .setOptions({ includeAllStates: true })
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .select("name username email role accountStatus isVerified createdAt avatar")
            .lean(),
        User.countDocuments(filter)
    ]);

    res.status(200).json({
        success: true,
        count: users.length,
        total,
        page,
        pages: Math.ceil(total / limit),
        data: users
    });
});

// @route   PATCH /api/v1/auth/admin/users/:id/status
// @access  Admin
exports.updateAdminUserStatus = asyncHandler(async (req, res) => {
    const { accountStatus } = req.body || {};
    if (!["active", "deactivated"].includes(accountStatus)) {
        return res.status(400).json({ success: false, message: "accountStatus must be active or deactivated" });
    }
    const targetId = req.params.id;
    const actorId = (req.user._id || req.user.id).toString();
    if (targetId === actorId && accountStatus !== "active") {
        return res.status(400).json({ success: false, message: "Cannot suspend your own admin account" });
    }

    const user = await User.findById(targetId).select("+refreshTokens").setOptions({ includeAllStates: true });
    if (!user) {
        return res.status(404).json({ success: false, message: "User not found" });
    }
    const oldStatus = user.accountStatus;
    user.accountStatus = accountStatus;
    if (accountStatus === "deactivated" && Array.isArray(user.refreshTokens)) {
        user.refreshTokens.forEach(t => { t.revoked = true; });
    }
    await user.save({ validateBeforeSave: false });

    await audit.logAudit({
        userId: actorId,
        action: accountStatus === "deactivated" ? "ADMIN_USER_SUSPEND" : "ADMIN_USER_REACTIVATE",
        resource: "User",
        resourceId: user._id,
        oldData: { accountStatus: oldStatus },
        newData: { accountStatus },
        ip: req.ip,
        userAgent: req.get("user-agent"),
        requestId: req.requestId
    });

    res.status(200).json({
        success: true,
        data: { id: user._id, username: user.username, accountStatus: user.accountStatus }
    });
});

// @route   PATCH /api/v1/auth/admin/users/:id/role
// @access  Admin
exports.updateAdminUserRole = asyncHandler(async (req, res) => {
    const { role } = req.body || {};
    if (!["user", "admin"].includes(role)) {
        return res.status(400).json({ success: false, message: "role must be user or admin" });
    }
    const targetId = req.params.id;
    const actorId = (req.user._id || req.user.id).toString();
    if (targetId === actorId && role !== "admin") {
        return res.status(400).json({ success: false, message: "Cannot demote your own admin account" });
    }

    const user = await User.findByIdAndUpdate(
        targetId,
        { role },
        { new: true, runValidators: true }
    ).select("name username email role accountStatus");
    if (!user) {
        return res.status(404).json({ success: false, message: "User not found" });
    }

    await audit.logAudit({
        userId: actorId,
        action: "ADMIN_USER_ROLE_CHANGE",
        resource: "User",
        resourceId: user._id,
        newData: { role },
        ip: req.ip,
        userAgent: req.get("user-agent"),
        requestId: req.requestId
    });

    res.status(200).json({ success: true, data: user });
});

// @route   POST /api/v1/auth/2fa/setup
exports.setupTwoFactor = asyncHandler(async (req, res) => {
    const userId = req.user?._id || req.user?.id;
    const user = await User.findById(userId).select("+twoFactorSecret +twoFactorPendingSecret");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    if (user.twoFactorEnabled) {
        return res.status(400).json({ success: false, message: "Two-factor authentication is already enabled" });
    }

    const secret = generateTotpSecret();
    user.twoFactorPendingSecret = secret;
    await user.save({ validateBeforeSave: false });

    const otpauthUrl = buildOtpAuthUri({
        issuer: "Zuvo",
        accountName: user.email || user.username || String(user._id),
        secret,
    });

    res.status(200).json({
        success: true,
        data: { secret, otpauthUrl },
    });
});

// @route   POST /api/v1/auth/2fa/verify
exports.verifyTwoFactor = asyncHandler(async (req, res) => {
    const userId = req.user?._id || req.user?.id;
    const code = String(req.body?.code || "").trim();
    const user = await User.findById(userId).select("+twoFactorSecret +twoFactorPendingSecret");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    if (!user.twoFactorPendingSecret) {
        return res.status(400).json({ success: false, message: "No pending 2FA setup found. Start setup first." });
    }
    if (!verifyTotpCode(user.twoFactorPendingSecret, code)) {
        return res.status(400).json({ success: false, message: "Invalid 6-digit authenticator code" });
    }

    user.twoFactorSecret = user.twoFactorPendingSecret;
    user.twoFactorPendingSecret = undefined;
    user.twoFactorEnabled = true;
    await user.save({ validateBeforeSave: false });

    res.status(200).json({
        success: true,
        message: "Two-factor authentication enabled",
        data: { twoFactorEnabled: true },
    });
});

// @route   POST /api/v1/auth/2fa/disable
exports.disableTwoFactor = asyncHandler(async (req, res) => {
    const userId = req.user?._id || req.user?.id;
    const code = String(req.body?.code || "").trim();
    const user = await User.findById(userId).select("+twoFactorSecret +twoFactorPendingSecret");
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    if (!user.twoFactorEnabled || !user.twoFactorSecret) {
        return res.status(400).json({ success: false, message: "Two-factor authentication is not enabled" });
    }
    if (!verifyTotpCode(user.twoFactorSecret, code)) {
        return res.status(400).json({ success: false, message: "Invalid 6-digit authenticator code" });
    }

    user.twoFactorEnabled = false;
    user.twoFactorSecret = undefined;
    user.twoFactorPendingSecret = undefined;
    await user.save({ validateBeforeSave: false });

    res.status(200).json({
        success: true,
        message: "Two-factor authentication disabled",
        data: { twoFactorEnabled: false },
    });
});
