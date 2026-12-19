const mongoose = require("mongoose");
const logger = require("./logger");

function resolveMongoUri(rawUri, dbName = "zuvo") {
    const uri = String(rawUri || "mongodb://localhost:27017").trim();
    const cleanDb = String(dbName || "zuvo").trim();
    try {
        const parsed = new URL(uri);
        const pathPart = parsed.pathname.replace(/^\/+|\/+$/g, "");
        if (!pathPart) {
            parsed.pathname = `/${cleanDb}`;
            return parsed.toString();
        }
        return uri;
    } catch {
        const stripped = uri.split("?")[0];
        const hasPathDb = /^mongodb(\+srv)?:\/\/[^/]+\/[^/?]+/i.test(stripped);
        if (hasPathDb || stripped.includes("?")) return uri;
        return uri.endsWith("/") ? `${uri}${cleanDb}` : `${uri}/${cleanDb}`;
    }
}

function redactMongoUri(uri) {
    try {
        const parsed = new URL(uri);
        if (parsed.username || parsed.password) {
            parsed.username = "***";
            parsed.password = "***";
        }
        return parsed.toString();
    } catch {
        return String(uri || "").replace(/\/\/([^:@/]+):([^@/]+)@/, "//***:***@");
    }
}

const connectDB = async () => {
    try {
        const uri = (process.env.MONGODB_URI || process.env.MONGO_URI || "mongodb://localhost:27017").trim();
        const dbName = (process.env.DB_NAME || "zuvo").trim();

        const mongoURI = resolveMongoUri(uri, dbName);

        const maxPoolSize = Math.max(5, Number.parseInt(process.env.MONGO_MAX_POOL_SIZE || "30", 10) || 30);
        const minPoolSize = Math.min(maxPoolSize, Math.max(1, Number.parseInt(process.env.MONGO_MIN_POOL_SIZE || "5", 10) || 5));

        await mongoose.connect(mongoURI, {
            maxPoolSize,
            minPoolSize,
            serverSelectionTimeoutMS: 5000,
            socketTimeoutMS: 45000,
            connectTimeoutMS: 10000,
            retryWrites: true,
            retryReads: true,
            heartbeatFrequencyMS: 10000,
        });

        // FIX I1/174: Use structured logger and redact credentials from URI
        logger.info(`MongoDB connected: ${redactMongoUri(mongoURI)}`);
    } catch (error) {
        // FIX I2: Log before exiting so the error appears in centralized logs
        logger.error(`MongoDB connection error: ${error.message}`);
        process.exit(1);
    }
};

module.exports = connectDB;
module.exports.resolveMongoUri = resolveMongoUri;
module.exports.redactMongoUri = redactMongoUri;

