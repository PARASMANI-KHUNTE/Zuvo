const crypto = require("crypto");

/**
 * Protect the Prometheus scrape endpoint with a shared secret.
 * Fails closed: when METRICS_SECRET is not configured, the endpoint is disabled.
 */
const requireMetricsAuth = (req, res, next) => {
    const secret = process.env.METRICS_SECRET;

    if (!secret) {
        return res.status(503).json({
            success: false,
            message: "Metrics endpoint is disabled"
        });
    }

    const authHeader = (req.headers && req.headers.authorization) || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";

    const provided = Buffer.from(token);
    const expected = Buffer.from(secret);
    const isValid = provided.length === expected.length && crypto.timingSafeEqual(provided, expected);

    if (!isValid) {
        return res.status(401).json({
            success: false,
            message: "Unauthorized"
        });
    }

    next();
};

module.exports = requireMetricsAuth;
