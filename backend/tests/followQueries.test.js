const { describe, it } = require("node:test");
const assert = require("node:assert");
const { acceptedRelationshipFilter } = require("../services/interactions/src/utils/followQueries");

describe("Follow List Queries", () => {
    it("restricts follower lists to accepted relationships", () => {
        assert.deepStrictEqual(
            acceptedRelationshipFilter("following", "user-1"),
            { following: "user-1", status: "following" }
        );
    });

    it("restricts following lists to accepted relationships", () => {
        assert.deepStrictEqual(
            acceptedRelationshipFilter("follower", "user-2"),
            { follower: "user-2", status: "following" }
        );
    });

    it("keeps the status filter when combined with an id list", () => {
        const ids = { $in: ["a", "b"] };
        const filter = { ...acceptedRelationshipFilter("follower", "me"), following: ids };

        assert.deepStrictEqual(filter, { follower: "me", status: "following", following: ids });
    });
});
