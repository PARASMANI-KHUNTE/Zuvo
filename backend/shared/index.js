// Infrastructure Layer (Core Utilities)
const connectDB = require("./infra/database");
const logger = require("./infra/logger");
const { redisClient, connectRedis } = require("./infra/redis");
const createCircuitBreaker = require("./infra/resilience");
const MessageBus = require("./infra/messageBus");
const metrics = require("./infra/metrics");
const requireMetricsAuth = require("./infra/metricsAuth");
const asyncHandler = require("./infra/asyncHandler");
const { requestTrace, asyncLocalStorage } = require("./infra/requestTrace");
const { initTracing } = require("./infra/tracing");
const secrets = require("./infra/secrets");
const faultInjection = require("./infra/faultInjection");
const errorHandler = require("./infra/errorHandler");
const emailService = require("./infra/email");
const internalServices = require("./infra/internalServices");
const HealthCheck = require("./infra/health");

const models = require("./domain/models");

// Domain Layer (Business Rules & Plugins)
const { authenticate, authorize, optionalAuth, requireInternalToken } = require("./domain/auth");
const rateLimiter = require("./domain/rateLimiter");
const security = require("./domain/security");
const validator = require("./domain/validator");
const softDelete = require("./domain/softDelete");
const attachAuthorProfiles = require("./domain/postAuthors");
const attachPostViewerState = require("./domain/postViewerState");
const attachViewerFollowStatus = require("./domain/userFollowState");
const audit = require("./domain/audit");
const versioning = require("./domain/versioning");
const MigrationRunner = require("./domain/migrations");
const workspaceManifest = require("./domain/workspaceManifest");
const chatThemes = require("./domain/chatThemes");
const richPosts = require("./domain/richPosts");
const contextAuth = require("./domain/contextAuth");
const communityVisibility = require("./domain/communityVisibility");
const { escapeRegex } = require("./utils/regex");

module.exports = {
    // Infra
    connectDB,
    logger,
    redisClient,
    connectRedis,
    createCircuitBreaker,
    MessageBus,
    metrics,
    requireMetricsAuth,
    asyncHandler,
    requestTrace,
    asyncLocalStorage,
    initTracing,
    secrets,
    faultInjection,
    errorHandler,
    emailService,
    internalServices,
    HealthCheck,

    // Domain
    models,
    authenticate,
    authorize,
    optionalAuth,
    requireInternalToken,
    rateLimiter,
    security,
    validator,
    softDelete,
    attachAuthorProfiles,
    attachPostViewerState,
    attachViewerFollowStatus,
    audit,
    versioning,
    MigrationRunner,
    workspaceManifest,
    chatThemes,
    richPosts,
    contextAuth,
    communityVisibility,
    escapeRegex
};
