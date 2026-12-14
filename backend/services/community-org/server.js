const dotenv = require("dotenv");
dotenv.config();

const express = require("express");
const compression = require("compression");
const { logger, requestTrace, connectDB, connectRedis, metrics, faultInjection, errorHandler, initTracing, HealthCheck } = require("@zuvo/shared");

const orgRoutes = require("./src/routes/orgRoutes");
const jobRoutes = require("./src/routes/jobRoutes");
const communityRoutes = require("./src/routes/communityRoutes");

process.env.SERVICE_NAME = "community-org-service";
initTracing(process.env.SERVICE_NAME);

const app = express();

app.use(requestTrace);
app.use(metrics.metricsMiddleware(process.env.SERVICE_NAME));
app.use(faultInjection);
app.use(compression());
app.use(express.json());

app.use("/api/v1/orgs", orgRoutes);
app.use("/api/v1/jobs", jobRoutes);
app.use("/api/v1/communities", communityRoutes);

metrics.mountMetrics(app);
app.get("/health", async (req, res) => {
    res.status(200).json(await HealthCheck.getHealth());
});

app.get("/ready", async (req, res) => {
    const ready = await HealthCheck.getReady();
    res.status(ready.status === "UP" ? 200 : 503).json(ready);
});

app.use(errorHandler);

const PORT = process.env.PORT || 8012;

const start = async () => {
    await connectDB();
    await connectRedis();
    app.listen(PORT, () => {
        logger.info(`Community & Org service is running on port ${PORT}`);
    });
};

if (require.main === module) {
    start().catch((err) => logger.error("Community & Org Service Startup Failed", err));
}

module.exports = app;
