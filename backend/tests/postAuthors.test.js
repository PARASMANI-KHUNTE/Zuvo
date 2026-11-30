const { describe, it } = require("node:test");
const assert = require("node:assert");
const attachAuthorProfiles = require("../shared/domain/postAuthors");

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
