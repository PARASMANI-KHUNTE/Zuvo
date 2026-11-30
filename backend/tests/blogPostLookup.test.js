const { describe, it } = require("node:test");
const assert = require("node:assert");
const { findPostByIdOrSlug } = require("../services/blog/src/utils/findPostByIdOrSlug");

const chain = (value) => ({ select: () => ({ lean: async () => value }) });

describe("Blog Post ID / Slug Lookup", () => {
    const hexSlug = "deadbeef0011223344556677";

    it("falls back to slug when a 24-character hex string is not an ObjectId", async () => {
        let slugQuery = null;
        const Post = {
            findById: () => chain(null),
            findOne: (query) => {
                slugQuery = query;
                return chain({ slug: hexSlug, title: "Hex slug post" });
            }
        };

        const post = await findPostByIdOrSlug(Post, hexSlug);

        assert.deepStrictEqual(slugQuery, { slug: hexSlug });
        assert.strictEqual(post.title, "Hex slug post");
    });

    it("uses the ObjectId match first", async () => {
        let findOneCalled = false;
        const Post = {
            findById: () => chain({ _id: hexSlug, title: "By id" }),
            findOne: () => { findOneCalled = true; return chain(null); }
        };

        const post = await findPostByIdOrSlug(Post, hexSlug);

        assert.strictEqual(post.title, "By id");
        assert.strictEqual(findOneCalled, false);
    });

    it("looks up normal slugs directly", async () => {
        let findByIdCalled = false;
        const Post = {
            findById: () => { findByIdCalled = true; return chain(null); },
            findOne: (query) => {
                assert.deepStrictEqual(query, { slug: "my-first-post" });
                return chain({ slug: "my-first-post" });
            }
        };

        await findPostByIdOrSlug(Post, "my-first-post");

        assert.strictEqual(findByIdCalled, false);
    });

    it("falls back to slug if the ObjectId lookup throws", async () => {
        const Post = {
            findById: () => ({
                select: () => ({
                    lean: async () => { throw new Error("CastError"); }
                })
            }),
            findOne: () => chain({ slug: hexSlug })
        };

        const post = await findPostByIdOrSlug(Post, hexSlug);

        assert.strictEqual(post.slug, hexSlug);
    });
});
