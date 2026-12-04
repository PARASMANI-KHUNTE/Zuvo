const { describe, it } = require("node:test");
const assert = require("node:assert");

const {
    DEFAULT_PAGE,
    DEFAULT_LIMIT,
    MAX_LIMIT,
    parsePagination,
    buildPaginationMeta,
    serializeNotification,
    getUserId,
    isValidObjectId
} = require("../services/realtime/src/notifications");

describe("Notification Pagination", () => {
    it("uses defaults when no page or limit is provided", () => {
        assert.deepStrictEqual(parsePagination(), {
            page: DEFAULT_PAGE,
            limit: DEFAULT_LIMIT,
            skip: 0
        });
    });

    it("parses string query values and computes the skip window", () => {
        assert.deepStrictEqual(parsePagination({ page: "3", limit: "10" }), {
            page: 3,
            limit: 10,
            skip: 20
        });
    });

    it("caps the limit so clients cannot request the whole collection", () => {
        const { limit } = parsePagination({ page: "1", limit: "1000" });
        assert.strictEqual(limit, MAX_LIMIT);
    });

    it("falls back to defaults for invalid, zero or negative values", () => {
        assert.deepStrictEqual(parsePagination({ page: "0", limit: "-5" }), {
            page: DEFAULT_PAGE,
            limit: DEFAULT_LIMIT,
            skip: 0
        });
        assert.deepStrictEqual(parsePagination({ page: "abc", limit: "NaN" }), {
            page: DEFAULT_PAGE,
            limit: DEFAULT_LIMIT,
            skip: 0
        });
    });

    it("builds pagination metadata for additional pages", () => {
        assert.deepStrictEqual(
            buildPaginationMeta({ total: 45, page: 2, limit: 20, count: 20 }),
            {
                page: 2,
                limit: 20,
                total: 45,
                totalPages: 3,
                count: 20,
                hasMore: true
            }
        );
    });

    it("reports the last page without more results", () => {
        assert.deepStrictEqual(
            buildPaginationMeta({ total: 45, page: 3, limit: 20, count: 5 }),
            {
                page: 3,
                limit: 20,
                total: 45,
                totalPages: 3,
                count: 5,
                hasMore: false
            }
        );
    });

    it("handles an empty notification history", () => {
        assert.deepStrictEqual(
            buildPaginationMeta({ total: 0, page: 1, limit: 20, count: 0 }),
            {
                page: 1,
                limit: 20,
                total: 0,
                totalPages: 1,
                count: 0,
                hasMore: false
            }
        );
    });
});

describe("Notification Serialization", () => {
    it("normalizes the stored type and read flag for clients", () => {
        const serialized = serializeNotification({
            _id: "1",
            type: "like",
            read: false
        });

        assert.strictEqual(serialized.type, "LIKE");
        assert.strictEqual(serialized.isRead, false);
    });

    it("supports mongoose documents with toObject()", () => {
        const serialized = serializeNotification({
            toObject: () => ({ _id: "2", type: "follow", read: true })
        });

        assert.strictEqual(serialized.type, "FOLLOW");
        assert.strictEqual(serialized.isRead, true);
    });

    it("defaults a missing type to system", () => {
        assert.strictEqual(serializeNotification({ read: true }).type, "SYSTEM");
    });

    it("returns falsy input unchanged", () => {
        assert.strictEqual(serializeNotification(null), null);
    });
});

describe("Notification Identity Helpers", () => {
    it("prefers the decoded _id and falls back to id", () => {
        assert.strictEqual(getUserId({ user: { _id: "a", id: "b" } }), "a");
        assert.strictEqual(getUserId({ user: { id: "b" } }), "b");
        assert.strictEqual(getUserId({}), undefined);
    });

    it("accepts only 24 character hexadecimal notification ids", () => {
        assert.strictEqual(isValidObjectId("507f1f77bcf86cd799439011"), true);
        assert.strictEqual(isValidObjectId("507F1F77BCF86CD799439011"), true);
        assert.strictEqual(isValidObjectId("not-an-object-id"), false);
        assert.strictEqual(isValidObjectId(undefined), false);
    });
});
