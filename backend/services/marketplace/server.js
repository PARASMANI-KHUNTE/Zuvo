const dotenv = require("dotenv");
dotenv.config();

const express = require("express");
const compression = require("compression");
const { logger, requestTrace, connectDB, connectRedis, metrics, faultInjection, errorHandler, initTracing, HealthCheck } = require("@zuvo/shared");

const marketplaceRoutes = require("./src/routes/marketplaceRoutes");

process.env.SERVICE_NAME = "marketplace-service";
initTracing(process.env.SERVICE_NAME);

const app = express();

app.use(requestTrace);
app.use(metrics.metricsMiddleware(process.env.SERVICE_NAME));
app.use(faultInjection);
app.use(compression());
app.use(express.json());

app.use("/api/v1/marketplace", marketplaceRoutes);

metrics.mountMetrics(app);
app.get("/health", async (req, res) => {
    res.status(200).json(await HealthCheck.getHealth());
});

app.get("/ready", async (req, res) => {
    const ready = await HealthCheck.getReady();
    res.status(ready.status === "UP" ? 200 : 503).json(ready);
});

app.use(errorHandler);

const PORT = process.env.PORT || 8009;

const start = async () => {
    await connectDB();
    await connectRedis();
    app.listen(PORT, () => {
        logger.info(`Marketplace service is running on port ${PORT}`);
    });
};

if (require.main === module) {
    start().catch((err) => logger.error("Marketplace Service Startup Failed", err));
}

module.exports = app;
