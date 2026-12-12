const { describe, it } = require("node:test");
const assert = require("node:assert");
const attachAuthorProfiles = require("../shared/domain/postAuthors");
const attachPostViewerState = require("../shared/domain/postViewerState");
const attachViewerFollowStatus = require("../shared/domain/userFollowState");

describe("Batched Post Author Enrichment", () => {
    it("uses a single batched lookup for all posts", async () => {
        const posts = [{ _id: "p1", author: "u1" }, { _id: "p2", author: "u2" }, { _id: "p3", author: "u1" }];
        let calls = 0;
        const client = {
            getUsersProfiles: async (ids) => {
                calls++;
                assert.deepStrictEqual(ids, ["u1", "u2", "u1"]);
                return [
                    { id: "u1", name: "Author One" },
                    { id: "u2", name: "Author Two" },
                    { id: "u1", name: "Author One" }
                ];
            }
        };

        const result = await attachAuthorProfiles(posts, client);

        assert.strictEqual(calls, 1);
        assert.strictEqual(result.length, 3);
        assert.strictEqual(result[0].author.name, "Author One");
        assert.strictEqual(result[1].author.name, "Author Two");
        assert.strictEqual(result[2]._id, "p3");
    });

    it("does not call the client for an empty page", async () => {
        let called = false;
        const client = {
            getUsersProfiles: async () => { called = true; return []; }
        };

        assert.deepStrictEqual(await attachAuthorProfiles([], client), []);
        assert.strictEqual(called, false);
    });

    it("keeps posts when the batch client returns no profiles", async () => {
        const posts = [{ _id: "p1", author: "u1" }];
        const result = await attachAuthorProfiles(posts, { getUsersProfiles: async () => [] });

        assert.strictEqual(result[0]._id, "p1");
        assert.strictEqual(result[0].author, undefined);
    });
});

describe("Post Viewer State Hydration", () => {
    it("marks liked and saved posts for an authenticated viewer", async () => {
        const posts = [
            { _id: "p1", title: "One" },
            { _id: "p2", title: "Two" },
            { _id: "p3", title: "Three" }
        ];
        const fakeQuery = (rows) => ({
            select: () => ({
                lean: async () => rows
            })
        });
        const Like = { find: () => fakeQuery([{ post: "p1" }, { post: "p3" }]) };
        const SavedPost = { find: () => fakeQuery([{ post: "p2" }, { post: "p3" }]) };

        const result = await attachPostViewerState(posts, "u1", { Like, SavedPost });
        assert.deepStrictEqual(result.map(p => [p.isLiked, p.isSaved]), [
            [true, false],
            [false, true],
            [true, true]
        ]);
    });

    it("returns false flags without querying when viewerId is missing", async () => {
        const result = await attachPostViewerState([{ _id: "p1" }], "");
        assert.deepStrictEqual(result, [{ _id: "p1", isLiked: false, isSaved: false }]);
    });
});

describe("Viewer Follow Status Hydration", () => {
    it("marks following and requested targets accurately", async () => {
        const users = [
            { id: "u1", username: "one" },
            { id: "u2", username: "two" },
            { id: "u3", username: "three" }
        ];
        const Relationship = {
            find: () => ({
                select: () => ({
                    lean: async () => [
                        { following: "u1", status: "following" },
                        { following: "u2", status: "requested" }
                    ]
                })
            })
        };

        const result = await attachViewerFollowStatus(users, "viewer", { Relationship });
        assert.deepStrictEqual(
            result.map(u => [u.isFollowing, u.followStatus]),
            [
                [true, "following"],
                [false, "requested"],
                [false, "none"]
            ]
        );
    });
});
