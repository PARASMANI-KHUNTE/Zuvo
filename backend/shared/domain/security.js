const mongoSanitize = require("express-mongo-sanitize");

/**
 * Enterprise Security Hardening Middleware
 * Sanitizes body, params, and query against NoSQL operator injection
 * without corrupting passwords, markdown, or valid URLs.
 */
const securityMiddleware = [
    (req, res, next) => {
        if (req.body) mongoSanitize.sanitize(req.body);
        if (req.params) mongoSanitize.sanitize(req.params);
        if (req.query) mongoSanitize.sanitize(req.query);
        next();
    }
];

module.exports = securityMiddleware;
