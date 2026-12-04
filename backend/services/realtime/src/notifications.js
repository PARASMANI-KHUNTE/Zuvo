const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

const toPositiveInt = (value, fallback) => {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

/**
 * Normalize a user supplied page/limit pair into a safe pagination window.
 * Invalid, negative or zero values fall back to the defaults and limit is
 * capped so a client cannot request the whole collection at once.
 */
const parsePagination = (query = {}) => {
    const page = toPositiveInt(query.page, DEFAULT_PAGE);
    const limit = Math.min(toPositiveInt(query.limit, DEFAULT_LIMIT), MAX_LIMIT);

    return {
        page,
        limit,
        skip: (page - 1) * limit
    };
};

const buildPaginationMeta = ({ total, page, limit, count }) => {
    const totalPages = Math.max(1, Math.ceil(total / limit));

    return {
        page,
        limit,
        total,
        totalPages,
        count,
        hasMore: page < totalPages
    };
};

/** Keep the legacy camelCase `isRead` flag while exposing a stable type. */
const serializeNotification = (notification) => {
    const raw = typeof notification?.toObject === "function"
        ? notification.toObject()
        : notification;

    if (!raw) return raw;

    return {
        ...raw,
        type: (raw.type || "system").toUpperCase(),
        isRead: Boolean(raw.read)
    };
};

const getUserId = (req) => req.user?._id || req.user?.id;

const isValidObjectId = (value) => /^[a-f\d]{24}$/i.test(String(value || ""));

module.exports = {
    DEFAULT_PAGE,
    DEFAULT_LIMIT,
    MAX_LIMIT,
    parsePagination,
    buildPaginationMeta,
    serializeNotification,
    getUserId,
    isValidObjectId
};
