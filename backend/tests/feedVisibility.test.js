const { describe, it } = require("node:test");
const assert = require("node:assert");
const { filterVisibleFeedItems } = require("../services/feed/src/filterFeedItems");

const idA = "507f1f77bcf86cd799439011";
const idB = "507f1f77bcf86cd799439012";
const idC = "507f1f77bcf86cd799439013";

describe("Cached Feed Visibility", () => {
    it("removes hidden and deleted posts from cached feed items", async () => {
        const items = [{ _id: idA }, { _id: idB }, { _id: idC }];
        const HiddenPost = {
            find: (query) => {
                assert.deepStrictEqual(query.post.$in, [idA, idB, idC]);
                return {
                    select: () => ({ lean: async () => [{ post: idB }] })
                };
            }
        };
        const Post = {
            find: (query) => {
                assert.deepStrictEqual(query._id.$in, [idA, idB, idC]);
                return {
                    select: () => ({ lean: async () => [{ _id: idC }] })
                };
            }
        };

        const result = await filterVisibleFeedItems({ items, userId: "user-1", Post, HiddenPost });

        assert.deepStrictEqual(result.map(item => item._id), [idA]);
    });

    it("keeps all items when nothing is hidden or deleted", async () => {
        const items = [{ _id: idA }, { _id: idB }];
        const empty = { find: () => ({ select: () => ({ lean: async () => [] }) }) };

        const result = await filterVisibleFeedItems({ items, userId: "user-1", Post: empty, HiddenPost: empty });

        assert.strictEqual(result.length, 2);
    });

    it("avoids database queries for an empty feed", async () => {
        let queried = false;
        const fail = { find: () => { queried = true; throw new Error("should not query"); } };

        const result = await filterVisibleFeedItems({ items: [], userId: "user-1", Post: fail, HiddenPost: fail });

        assert.deepStrictEqual(result, []);
        assert.strictEqual(queried, false);
    });
});
