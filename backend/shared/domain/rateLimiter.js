const logger = require("../infra/logger");
const { redisClient } = require("../infra/redis");

/**
 * Advanced Redis-backed rate limiter.
 * FIX J3: Uses Lua script for atomic INCR + EXPIRE — prevents race condition
 * where window could be reset on high-concurrency requests.
 * @param {number} windowInSeconds - Time window
 * @param {number} maxRequests - Max requests allowed in the window
 */

// Lua script: atomically increments counter and sets expiry only on first call
const rateLimitLua = `
local key = KEYS[1]
local window = tonumber(ARGV[1])
local current = redis.call("INCR", key)
if current == 1 then
    redis.call("EXPIRE", key, window)
end
return current
`;

const buildRateLimitKey = (req) => {
    const actor = req.user?.id || req.user?._id || req.ip || "unknown";
    const combined = `${req.baseUrl || ""}${req.path || ""}`;
    const cleanPath = (combined || (req.originalUrl || "").split("?")[0] || "/").replace(/\/+$/, "") || "/";
    return `ratelimit:${actor}:${cleanPath}`;
};

const rateLimiter = (windowInSeconds, maxRequests, options = {}) => {
    const failClosed = Boolean(options.failClosed);
    return async (req, res, next) => {
        if (!redisClient?.isOpen) {
            if (failClosed) {
                return res.status(503).json({
                    success: false,
                    message: "Service temporarily unavailable",
                });
            }
            return next();
        }
        const key = buildRateLimitKey(req);

        try {
            // Atomic INCR + conditional EXPIRE via Lua script
            const requests = await redisClient.eval(rateLimitLua, {
                keys: [key],
                arguments: [windowInSeconds.toString()]
            });

            if (requests > maxRequests) {
                logger.warn(`Rate limit exceeded for ${key}`);
                return res.status(429).json({
                    success: false,
                    message: "Too many requests, please try again later"
                });
            }

            next();
        } catch (err) {
            logger.error("Rate Limiter Error", err);
            if (failClosed) {
                return res.status(503).json({
                    success: false,
                    message: "Service temporarily unavailable",
                });
            }
            next(); // Fail open for non-sensitive availability in case of Redis failure
        }
    };
};

module.exports = rateLimiter;
module.exports.buildRateLimitKey = buildRateLimitKey;
