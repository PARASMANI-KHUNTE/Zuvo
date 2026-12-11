const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const authenticate = (req, res, next) => {
    let token;

    if (
        req.headers.authorization &&
        req.headers.authorization.startsWith("Bearer")
    ) {
        token = req.headers.authorization.split(" ")[1];
    }

    if (!token) {
        return res.status(401).json({ success: false, message: "Not authorized to access this route" });
    }

    try {
        const secret = process.env.ACCESS_TOKEN_SECRET || process.env.JWT_SECRET;
        if (!secret) {
            return res.status(500).json({ success: false, message: "Server authentication configuration error" });
        }
        const decoded = jwt.verify(token, secret);
        req.user = decoded;
        next();
    } catch (err) {
        return res.status(401).json({ success: false, message: "Not authorized to access this route" });
    }
};

const authorize = (...roles) => {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                message: "Not authorized to access this route"
            });
        }
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: `User role ${req.user.role} is not authorized to access this route`
            });
        }
        next();
    };
};

const optionalAuth = (req, res, next) => {
    if (req.headers.authorization && req.headers.authorization.startsWith("Bearer")) {
        return authenticate(req, res, next);
    }
    next();
};

/**
 * Service-to-service authentication for /internal/* routes.
 * Compares in constant time and fails closed when no token is configured.
 */
const requireInternalToken = (req, res, next) => {
    const expected = process.env.INTERNAL_SERVICE_TOKEN;

    if (!expected) {
        return res.status(503).json({
            success: false,
            message: "Internal service authentication is not configured"
        });
    }

    const provided = Buffer.from((req.headers && req.headers["x-internal-token"]) || "");
    const secret = Buffer.from(expected);

    if (provided.length !== secret.length || !crypto.timingSafeEqual(provided, secret)) {
        return res.status(401).json({
            success: false,
            message: "Invalid internal service token"
        });
    }

    next();
};

module.exports = { authenticate, authorize, optionalAuth, requireInternalToken };
