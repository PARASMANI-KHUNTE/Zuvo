const mongoose = require("mongoose");
const logger = require("./logger");

function resolveMongoUri(rawUri, dbName = "zuvo") {
    const uri = String(rawUri || "mongodb://localhost:27017").trim();
    const cleanDb = String(dbName || "zuvo").trim();
    try {
        const parsed = new URL(uri);
        // Azure Cosmos DB specific handling
        if (parsed.hostname.includes('.documents.azure.com')) {
            // Cosmos DB doesn't support retryWrites by default
            let search = parsed.search;
            if (search) {
                search = search.replace(/retryWrites=true/gi, 'retryWrites=false');
                search = search.replace(/&retryWrites=true/gi, '');
                search = search.replace(/\?retryWrites=true/gi, '?');
                parsed.search = search;
            }
            // Ensure TLS invalid certs flag for student account workarounds
            if (!parsed.search.includes('tlsInvalidCerts')) {
                parsed.search = parsed.search + (parsed.search ? '&' : '?') + 'tlsInvalidCerts=true';
            }
        }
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

        // Detect Azure Cosmos DB hostname for compatibility settings
        const parsedUri = new URL(uri);
        const isCosmosDb = parsedUri.hostname?.includes('.documents.azure.com');

        const maxPoolSize = Math.max(5, Number.parseInt(process.env.MONGO_MAX_POOL_SIZE || "30", 10) || 30);
        const minPoolSize = Math.min(maxPoolSize, Math.max(1, Number.parseInt(process.env.MONGO_MIN_POOL_SIZE || "5", 10) || 5));

        const connOptions = {
            maxPoolSize,
            minPoolSize,
            serverSelectionTimeoutMs: isCosmosDb ? 10000 : 5000,
            socketTimeoutMs: 45000,
            connectTimeoutMs: 10000,
            retryWrites: false, // CRITICAL: Cosmos DB doesn't support retryWrites
            retryReads: true,
            heartbeatFrequencyMs: 10000,
        };

        await mongoose.connect(mongoURI, connOptions);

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

