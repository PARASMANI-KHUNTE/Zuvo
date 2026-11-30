/**
 * Bring up dependencies before accepting HTTP traffic.
 * The listener is only started after Mongo and Redis are connected.
 */
const startService = async ({ connectDB, connectRedis, listen }) => {
    await connectDB();
    await connectRedis();
    return listen();
};

module.exports = startService;
