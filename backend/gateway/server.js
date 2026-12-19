const express = require("express");
const dotenv = require("dotenv");
const helmet = require("helmet");
const cors = require("cors");
const compression = require("compression");
const morgan = require("morgan");
const swaggerUi = require("swagger-ui-express");
const swaggerDocs = require("./src/docs/swagger");
const contractValidator = require("./src/middleware/contractValidator");
const { buildGatewayCspDirectives } = require("./src/cspDirectives");

const { logger, requestTrace, metrics, requireMetricsAuth, security, rateLimiter, initTracing, versioning, faultInjection, HealthCheck, errorHandler, authenticate, authorize, optionalAuth, MessageBus, connectRedis } = require("@zuvo/shared");
const { normalizeBehaviourBatch } = require("./src/utils/behaviourEvents");


// Initialize Tracing FIRST
initTracing("gateway");


const http = require("http");
const { createProxyMiddleware } = require("http-proxy-middleware");

const proxyAgent = new http.Agent({
    keepAlive: true,
    maxSockets: Math.max(50, Number.parseInt(process.env.GATEWAY_MAX_SOCKETS || "256", 10) || 256),
    maxFreeSockets: 64,
    keepAliveMsecs: 30000,
    timeout: 30000,
});

dotenv.config();

// Set service name for logger
process.env.SERVICE_NAME = "gateway";

const app = express();
app.set("trust proxy", 1);
const server = http.createServer(app);
server.setMaxListeners(30);
// Exceed standard client/proxy idle keep-alive windows to prevent stale socket hangs
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
const enableSecurityMiddleware = process.env.ENABLE_SECURITY_MIDDLEWARE === "true";
const enableVersioning = process.env.ENABLE_VERSIONING === "true";
const enableContractValidation = process.env.ENABLE_CONTRACT_VALIDATION === "true";
const enableFaultInjection = process.env.ENABLE_FAULT_INJECTION === "true";

// Security and Logging — must be first for CORS, Helmet
app.use(helmet({
    contentSecurityPolicy: {
        directives: buildGatewayCspDirectives(process.env)
    }
}));
if (process.env.NODE_ENV !== "production") {
    app.use(morgan("dev"));
}
const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:3000")
    .split(",")
    .map((o) => o.trim())
    .filter((o) => o && o !== "*");
app.use(cors({
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }
        return callback(new Error("Not allowed by CORS"));
    },
    credentials: true
}));
app.use(compression());

// Security middleware — always sanitize req.query / req.params / req.body against NoSQL operator injection
app.use(security);
if (enableVersioning) {
    app.use(versioning("v1"));
}
app.use(metrics.metricsMiddleware("gateway"));
if (enableFaultInjection) {
    app.use(faultInjection);
}

app.use(requestTrace);

// API Documentation (disabled in production unless explicitly enabled)
if (process.env.NODE_ENV !== "production" || process.env.ENABLE_API_DOCS === "true") {
    app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerDocs));
}

// Proxy Definitions
const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || "http://localhost:8000";
const BLOG_SERVICE_URL = process.env.BLOG_SERVICE_URL || "http://localhost:8001";
const MEDIA_SERVICE_URL = process.env.MEDIA_SERVICE_URL || "http://localhost:8003";
const INTERACTIONS_SERVICE_URL = process.env.INTERACTIONS_SERVICE_URL || "http://localhost:8002";
const FEED_SERVICE_URL = process.env.FEED_SERVICE_URL || "http://localhost:8005";
const SEARCH_SERVICE_URL = process.env.SEARCH_SERVICE_URL || "http://localhost:8006";
const CHAT_SERVICE_URL = process.env.CHAT_SERVICE_URL || "http://localhost:8007";
const REALTIME_SERVICE_URL = process.env.REALTIME_SERVICE_URL || "http://localhost:8004";
const WORKER_SERVICE_URL = process.env.WORKER_SERVICE_URL || "http://localhost:8010";
const AI_ML_SERVICE_URL = process.env.AI_ML_SERVICE_URL || "http://localhost:8008";
const COMMUNITY_ORG_SERVICE_URL = process.env.COMMUNITY_ORG_SERVICE_URL || "http://localhost:8012";
const LIVE_SERVICE_URL = process.env.LIVE_SERVICE_URL || "http://localhost:8011";
const MARKETPLACE_SERVICE_URL = process.env.MARKETPLACE_SERVICE_URL || "http://localhost:8009";


// Route grouping
const proxyConfig = (prefix, target) => ({
    target,
    changeOrigin: true,
    agent: proxyAgent,
    pathFilter: (p) => p === prefix || p.startsWith(`${prefix}/`),
    proxyTimeout: 60000,
    timeout: 60000,
    on: {
        proxyReq: (proxyReq, req, res) => {
            const requestId = req.requestId || "unknown";
            proxyReq.setHeader("X-Request-ID", requestId);

            if (req.headers.authorization) {
                logger.info(`ProxyReq [${prefix}]: Forwarding Auth (ID: ${requestId})`);
            }
            if (req.headers.cookie) {
                try {
                    const cookieNames = req.headers.cookie.split(';').map(c => c.split('=')[0].trim());
                    logger.info(`ProxyReq [${prefix}]: Forwarding Chips: ${cookieNames.join(', ')}`);
                } catch (e) {
                    logger.warn(`ProxyReq [${prefix}]: Malformed Cookie header`);
                }
            }
        },
        proxyRes: (proxyRes, req, res) => {
            if (proxyRes.headers['set-cookie']) {
                logger.info(`ProxyRes [${prefix}]: Received Set-Cookie`);
            }
        },
        error: (err, req, res, next) => {
            logger.error(`Proxy Error [${prefix}]: ${err.message}`, { stack: err.stack });

            if (!res.headersSent) {
                // If it's a browser navigation (like OAuth redirect), redirect to frontend UI
                const isBrowserReq = req.headers.accept && req.headers.accept.includes("text/html");
                if (isBrowserReq && process.env.CORS_ORIGIN) {
                    return res.redirect(`${process.env.CORS_ORIGIN}/auth/login?error=service_unavailable`);
                }

                res.status(502).json({
                    success: false,
                    message: "Gateway Timeout or Service Error",
                    ...(process.env.NODE_ENV === "production" ? {} : { error: err.message })
                });
            }
        }
    }
});

// Internal service routes must never be reachable through the public gateway.
const INTERNAL_ROUTE_RE = /^\/api\/v1\/[^/]+\/internal(?:\/|$)/i;
app.use((req, res, next) => {
    let decodedPath = req.path || "";
    try {
        decodedPath = decodeURIComponent(decodedPath);
    } catch {
        return res.status(400).json({ success: false, message: "Malformed URL path" });
    }
    const normalizedPath = decodedPath.replace(/\/{2,}/g, "/");
    if (INTERNAL_ROUTE_RE.test(normalizedPath) || normalizedPath.toLowerCase().includes("/internal/")) {
        return res.status(404).json({ success: false, message: "Not found" });
    }
    next();
});

app.use(createProxyMiddleware(proxyConfig("/api/v1/auth", AUTH_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/api/v1/blogs", BLOG_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/api/v1/media", MEDIA_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/api/v1/interactions", INTERACTIONS_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/api/v1/stories", INTERACTIONS_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/api/v1/feed", FEED_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/api/v1/search", SEARCH_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/api/v1/chat", CHAT_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/api/v1/notifications", REALTIME_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/api/v1/orgs", COMMUNITY_ORG_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/api/v1/jobs", COMMUNITY_ORG_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/api/v1/communities", COMMUNITY_ORG_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/api/v1/calls", LIVE_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/api/v1/spaces", LIVE_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/api/v1/streams", LIVE_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/webhooks/livekit", LIVE_SERVICE_URL)));
app.use(createProxyMiddleware(proxyConfig("/api/v1/marketplace", MARKETPLACE_SERVICE_URL)));

// Behaviour Event Ingestion (non-blocking -> Redis Streams)
app.post(
    "/api/v1/events/batch",
    rateLimiter(60, 120),
    express.json({ limit: "64kb" }),
    ...(enableSecurityMiddleware ? [security] : []),
    ...(enableContractValidation ? [contractValidator] : []),
    optionalAuth,
    async (req, res) => {
    const userId = req.user?._id || req.user?.id || null;
    const events = normalizeBehaviourBatch(req.body?.events, userId);
    if (events.length === 0) {
        return res.status(400).json({ success: false, message: "No valid behaviour events provided" });
    }
    MessageBus.publish("zuvo_tasks", {
        type: "BEHAVIOUR_BATCH",
        events
    }).catch(err => logger.warn(`Failed to queue BEHAVIOUR_BATCH: ${err.message}`));

    res.status(202).json({ success: true, accepted: events.length });
});

// Admin-only operational endpoints (dead-letter queue inspection).
app.use("/admin", authenticate, authorize("admin"));
app.use(createProxyMiddleware(proxyConfig("/admin", WORKER_SERVICE_URL)));

// WebSocket Proxy (mount at root with pathFilter so /socket.io is preserved for HTTP polling)
const wsProxy = createProxyMiddleware({
    target: REALTIME_SERVICE_URL,
    pathFilter: (p) => p === "/socket.io" || p.startsWith("/socket.io/"),
    ws: true,
    changeOrigin: true,
    agent: proxyAgent,
    logger: logger,
    on: {
        error: (err, req, res) => {
            logger.error(`WebSocket Proxy Error: ${err.message}`);
        }
    }
});
app.use(wsProxy);






// Metrics endpoint for Prometheus
app.get("/metrics", requireMetricsAuth, async (req, res) => {
    res.set("Content-Type", metrics.register.contentType);
    res.end(await metrics.register.metrics());
});

// Health Checks
app.get("/health", async (req, res) => {
    res.status(200).json(await HealthCheck.getHealth());
});

app.get("/ready", async (req, res) => {
    const redis = await HealthCheck.checkRedis();
    res.status(redis.status === "UP" ? 200 : 503).json({
        status: redis.status,
        timestamp: new Date().toISOString(),
        service: process.env.SERVICE_NAME || "gateway",
        checks: { redis }
    });
});

// Global Error Handler
app.use(errorHandler);

const PORT = process.env.GATEWAY_PORT || 5000;
connectRedis()
    .then(() => {
        logger.info("API Gateway connected to Redis");
    })
    .catch((err) => {
        logger.error("API Gateway Redis connection failed on boot", err);
    })
    .finally(() => {
        server.listen(PORT, () => {
            logger.info(`API Gateway is running on port ${PORT}`);
        });
    });

// WebSocket Upgrade Handler
server.on("upgrade", (req, socket, head) => {
    if (req.url && (req.url === "/socket.io" || req.url.startsWith("/socket.io/") || req.url.startsWith("/socket.io?"))) {
        wsProxy.upgrade(req, socket, head);
    } else {
        socket.destroy();
    }
});

