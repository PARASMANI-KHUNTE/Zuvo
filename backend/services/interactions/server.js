const express = require("express");
const dotenv = require("dotenv");
const helmet = require("helmet");
const cors = require("cors");
const compression = require("compression");

dotenv.config();
process.env.SERVICE_NAME = "interaction-service";

const { connectDB, logger, requestTrace, connectRedis, initTracing, metrics, faultInjection, errorHandler, HealthCheck } = require("@zuvo/shared");

initTracing(process.env.SERVICE_NAME);

const interactionRoutes = require("./src/routes/interactions");
const storyRoutes = require("./src/routes/stories");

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
app.use(express.json());

// Routes
app.use("/api/v1/interactions", interactionRoutes);
app.use("/api/v1/stories", storyRoutes);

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

const start = async () => {
    try {
        await connectDB();
        await connectRedis();

        const PORT = process.env.PORT || 8002;
        app.listen(PORT, () => {
            logger.info(`Interaction service is running on port ${PORT}`);
        });
    } catch (err) {
        logger.error("Interaction service startup failed", err);
        process.exit(1);
    }
};

start();
