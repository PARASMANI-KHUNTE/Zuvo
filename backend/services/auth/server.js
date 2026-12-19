const express = require("express");
const dotenv = require("dotenv");
const helmet = require("helmet");
const cors = require("cors");
const compression = require("compression");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
dotenv.config();
process.env.SERVICE_NAME = "auth-service";

const { connectDB, connectRedis, logger, requestTrace, initTracing, metrics, faultInjection, errorHandler, HealthCheck } = require("@zuvo/shared");
const passport = require("passport");
require("./src/config/passport");

initTracing("auth-service");
const authRoutes = require("./src/routes/auth");

const app = express();
app.set("trust proxy", 1);
app.set("etag", false);
app.use(requestTrace);
app.use(metrics.metricsMiddleware("auth-service"));
app.use(faultInjection);


// Security Middlewares
app.use(helmet());
app.use(cors({
    origin: process.env.CORS_ORIGIN || "http://localhost:3000",
    credentials: true
}));
app.use(compression());
app.use(cookieParser());
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));
app.use(passport.initialize());

// Rate Limiting (exempt service-to-service /internal routes)
const INTERNAL_AUTH_PATH_RE = /^\/v1\/auth\/internal(?:\/|$)/i;
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: Math.max(10, Number.parseInt(process.env.RATE_LIMIT_MAX || "100", 10) || 100),
    skip: (req) => INTERNAL_AUTH_PATH_RE.test(req.path || "") && Boolean(req.headers["x-internal-token"]),
    message: "Too many requests from this IP, please try again after 15 minutes"
});
app.use("/api", limiter);

// Database + Redis Connection
connectDB();
connectRedis().catch(err => logger.error("Redis connection failed:", err.message));

// Routes
app.use("/api/v1/auth", authRoutes);

metrics.mountMetrics(app);
// Health Checks
app.get("/health", async (req, res) => {
    res.status(200).json(await HealthCheck.getHealth());
});

app.get("/ready", async (req, res) => {
    const ready = await HealthCheck.getReady();
    res.status(ready.status === "UP" ? 200 : 503).json(ready);
});

// Error Handling
app.use(errorHandler);

const PORT = process.env.PORT || 8000;
app.listen(PORT, () => {
    logger.info(`Auth service is running on port ${PORT}`);
});
