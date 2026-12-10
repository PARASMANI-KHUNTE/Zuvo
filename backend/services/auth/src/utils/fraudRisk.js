const { internalServices, redisClient } = require("@zuvo/shared");

async function evaluateAuthRisk(email, req, serviceClient = internalServices) {
    let recentAttempts = 0;
    const ip = req?.ip || "unknown";

    if (redisClient?.isOpen) {
        try {
            const key = `auth:attempts:${ip}`;
            recentAttempts = await redisClient.incr(key);
            if (recentAttempts === 1) {
                await redisClient.expire(key, 300);
            }
        } catch {
            recentAttempts = 0;
        }
    }

    const userAgent = typeof req?.get === "function" ? req.get("user-agent") || "" : "";
    const result = await serviceClient.callAiMl(
        "/internal/ml/fraud/auth-risk",
        { email: email || "", ip, userAgent, recentAttempts },
        { riskScore: 0, action: "allow", reasons: [], isFallback: true },
        req?.requestId
    );

    return result || { riskScore: 0, action: "allow", reasons: [] };
}

module.exports = { evaluateAuthRisk };
