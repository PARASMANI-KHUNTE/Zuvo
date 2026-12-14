const dotenv = require("dotenv");
dotenv.config();

const express = require("express");
const compression = require("compression");
const { logger, requestTrace, connectDB, connectRedis, metrics, faultInjection, errorHandler, initTracing, HealthCheck } = require("@zuvo/shared");

const callRoutes = require("./src/routes/callRoutes");
const spaceRoutes = require("./src/routes/spaceRoutes");
const streamRoutes = require("./src/routes/streamRoutes");
const { handleLiveKitWebhook } = require("./src/controllers/streamController");

process.env.SERVICE_NAME = "live-service";
initTracing(process.env.SERVICE_NAME);

const app = express();

app.use(requestTrace);
app.use(metrics.metricsMiddleware(process.env.SERVICE_NAME));
app.use(faultInjection);
app.use(compression());

// Preserve raw body for constant-time webhook SHA-256 verification
app.post("/webhooks/livekit", express.raw({ type: "*/*", limit: "1mb" }), handleLiveKitWebhook);

app.use(express.json());

app.use("/api/v1/calls", callRoutes);
app.use("/api/v1/spaces", spaceRoutes);
app.use("/api/v1/streams", streamRoutes);

metrics.mountMetrics(app);
app.get("/health", async (req, res) => {
    res.status(200).json(await HealthCheck.getHealth());
});

app.get("/ready", async (req, res) => {
    const ready = await HealthCheck.getReady();
    res.status(ready.status === "UP" ? 200 : 503).json(ready);
});

app.use(errorHandler);

const PORT = process.env.PORT || 8011;

const start = async () => {
    await connectDB();
    await connectRedis();
    app.listen(PORT, () => {
        logger.info(`Live service is running on port ${PORT}`);
    });
};

if (require.main === module) {
    start().catch((err) => logger.error("Live Service Startup Failed", err));
}

module.exports = app;
