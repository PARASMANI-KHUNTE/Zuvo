const express = require("express");
const dotenv = require("dotenv");
const helmet = require("helmet");
const cors = require("cors");
const compression = require("compression");
const cookieParser = require("cookie-parser");

dotenv.config();
process.env.SERVICE_NAME = "media-service";

const { connectDB, logger, requestTrace, connectRedis, initTracing, metrics, faultInjection, errorHandler, HealthCheck } = require("@zuvo/shared");

initTracing(process.env.SERVICE_NAME);

const mediaRoutes = require("./src/routes/media");

const app = express();

// Middleware
app.use(requestTrace);
app.use(metrics.metricsMiddleware(process.env.SERVICE_NAME));
app.use(faultInjection);

app.use(helmet());
app.use(cors({
    origin: process.env.CORS_ORIGIN || "http://localhost:3000",
    credentials: true
}));
app.use(compression());
app.use(cookieParser());
app.use(express.json());

// Routes
app.use("/api/v1/media", mediaRoutes);

// Health Checks
metrics.mountMetrics(app);
app.get("/health", async (req, res) => {
    res.status(200).json(await HealthCheck.getHealth());
});

app.get("/ready", async (req, res) => {
    const ready = await HealthCheck.getReady();
    res.status(ready.status === "UP" ? 200 : 503).json(ready);
});

// Error Handling
app.use(errorHandler);

// Database/Redis Connections then Listen
const PORT = process.env.PORT || 8003;
Promise.all([connectDB(), connectRedis()])
    .then(() => {
        app.listen(PORT, () => {
            logger.info(`Media service is running on port ${PORT}`);
        });
    })
    .catch((err) => {
        logger.error("Media Service Startup Failed", err);
        process.exit(1);
    });
