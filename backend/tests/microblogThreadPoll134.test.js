const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { models, redisClient, internalServices, audit, MessageBus } = require("@zuvo/shared");
const Post = models.Post();
const PollVote = models.PollVote();

function makeRes() {
    return {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        },
    };
}

function callHandler(handler, req, res) {
    return new Promise((resolve, reject) => {
        const origJson = res.json.bind(res);
        res.json = (payload) => {
            origJson(payload);
            resolve(res);
            return res;
        };
        handler(req, res, (err) => {
            if (err) reject(err);
            else resolve(res);
        });
    });
}

describe("Phase 2: Microblogs, Threads, Reposts & Atomic Polls (#125, #134)", () => {
    const cleanups = [];

    afterEach(() => {
        while (cleanups.length) cleanups.pop()();
    });

    it("requires title for article posts, but allows untitled micro, thread, poll, and repost documents (#125)", () => {
        const invalidArticle = new Post({
            postType: "article",
            content: "Long form essay without a title",
            author: "507f1f77bcf86cd799439011",
        });
        const articleErr = invalidArticle.validateSync();
        assert.ok(articleErr?.errors?.title, "Article without title must fail validation");

        const micro = new Post({
            postType: "micro",
            content: "Shipping Zuvo Phase 2 today!",
            author: "507f1f77bcf86cd799439011",
        });
        assert.equal(micro.validateSync(), undefined);

        const poll = new Post({
            postType: "poll",
            content: "Favorite theme?",
            author: "507f1f77bcf86cd799439011",
            poll: {
                question: "Favorite theme?",
                options: [
                    { id: "opt_1", text: "Noir", votesCount: 0 },
                    { id: "opt_2", text: "Nord", votesCount: 0 },
                ],
            },
        });
        assert.equal(poll.validateSync(), undefined);

        const repost = new Post({
            postType: "repost",
            repostOfPostId: "507f1f77bcf86cd799439012",
            author: "507f1f77bcf86cd799439011",
        });
        assert.equal(repost.validateSync(), undefined);
    });

    it("votePoll prevents duplicate/concurrent voting (409) and increments counts atomically", async () => {
        const postId = "507f1f77bcf86cd799439051";
        const userId = "507f1f77bcf86cd799439011";
        const votedUsers = new Set();

        const pollState = {
            _id: postId,
            postType: "poll",
            status: "published",
            poll: {
                question: "Tabs vs Spaces?",
                expiresAt: new Date(Date.now() + 3600 * 1000),
                totalVotes: 0,
                options: [
                    { id: "opt_1", text: "Spaces", votesCount: 0 },
                    { id: "opt_2", text: "Tabs", votesCount: 0 },
                ],
            },
        };

        const origFindById = Post.findById;
        const origFindOneAndUpdate = Post.findOneAndUpdate;
        const origVoteCreate = PollVote.create;
        const origSet = redisClient.set;
        const origHIncrBy = redisClient.hIncrBy;
        cleanups.push(() => {
            Post.findById = origFindById;
            Post.findOneAndUpdate = origFindOneAndUpdate;
            PollVote.create = origVoteCreate;
            redisClient.set = origSet;
            redisClient.hIncrBy = origHIncrBy;
        });

        Post.findById = () => ({
            select: () => ({
                lean: async () => pollState,
            }),
        });
        PollVote.create = async ({ userId: uid }) => {
            const k = uid.toString();
            if (votedUsers.has(k)) {
                const err = new Error("E11000 duplicate key");
                err.code = 11000;
                throw err;
            }
            votedUsers.add(k);
            return { postId, userId: k, optionId: "opt_1" };
        };
        Post.findOneAndUpdate = () => ({
            select: () => ({
                lean: async () => {
                    pollState.poll.options[0].votesCount += 1;
                    pollState.poll.totalVotes += 1;
                    return pollState;
                },
            }),
        });

        const controller = require("../services/blog/src/controllers/blog");

        // Run two simultaneous votes from the same user
        const r1 = makeRes();
        const r2 = makeRes();
        await Promise.all([
            callHandler(controller.votePoll, { user: { id: userId }, params: { id: postId }, body: { optionId: "opt_1" } }, r1),
            callHandler(controller.votePoll, { user: { id: userId }, params: { id: postId }, body: { optionId: "opt_1" } }, r2),
        ]);

        const statuses = [r1.statusCode, r2.statusCode].sort((a, b) => a - b);
        assert.deepEqual(statuses, [200, 409]);
        assert.equal(pollState.poll.totalVotes, 1);
    });

    it("repostPost creates quote post, increments repostsCount, and getThread sorts by threadOrder", async () => {
        const targetId = "507f1f77bcf86cd799439061";
        const actorId = "507f1f77bcf86cd799439011";

        const origPostFindById = Post.findById;
        const origPostCreate = Post.create;
        const origPostUpdate = Post.findByIdAndUpdate;
        const origPostFind = Post.find;
        const origAudit = audit.logAudit;
        const origPublish = MessageBus.publish;
        const origGetProfiles = internalServices.getUsersProfiles;
        const origLike = models.Like().find;
        const origSaved = models.SavedPost().find;
        cleanups.push(() => {
            Post.findById = origPostFindById;
            Post.create = origPostCreate;
            Post.findByIdAndUpdate = origPostUpdate;
            Post.find = origPostFind;
            audit.logAudit = origAudit;
            MessageBus.publish = origPublish;
            internalServices.getUsersProfiles = origGetProfiles;
            models.Like().find = origLike;
            models.SavedPost().find = origSaved;
        });

        let createdQuote = null;
        let repostIncremented = false;
        Post.findById = () => ({
            select: () => ({
                lean: async () => ({
                    _id: targetId,
                    status: "published",
                    title: "",
                    content: "Original thought",
                    threadRootId: targetId,
                }),
            }),
        });
        Post.create = async (doc) => {
            createdQuote = { ...doc, _id: "507f1f77bcf86cd799439062" };
            return createdQuote;
        };
        Post.findByIdAndUpdate = async () => {
            repostIncremented = true;
            return {};
        };
        audit.logAudit = async () => {};
        MessageBus.publish = async () => {};
        internalServices.getUsersProfiles = async () => [];
        models.Like().find = () => ({ select: () => ({ lean: async () => [] }) });
        models.SavedPost().find = () => ({ select: () => ({ lean: async () => [] }) });

        const controller = require("../services/blog/src/controllers/blog");
        const resRepost = makeRes();
        await callHandler(
            controller.repostPost,
            { user: { id: actorId }, params: { id: targetId }, body: { quoteContent: "Great insight!" } },
            resRepost
        );
        assert.equal(resRepost.statusCode, 201);
        assert.equal(createdQuote.postType, "repost");
        assert.equal(createdQuote.quotedPostId.toString(), targetId);
        assert.equal(repostIncremented, true);

        Post.find = () => ({
            sort: () => ({
                select: () => ({
                    lean: async () => [
                        { _id: targetId, postType: "thread", threadRootId: targetId, threadOrder: 0, content: "Part 1", author: actorId },
                        { _id: "507f1f77bcf86cd799439063", postType: "thread", threadRootId: targetId, threadOrder: 1, content: "Part 2", author: actorId },
                    ],
                }),
            }),
        });
        const resThread = makeRes();
        await callHandler(controller.getThread, { params: { id: targetId }, user: null }, resThread);
        assert.equal(resThread.statusCode, 200);
        assert.equal(resThread.body.data.length, 2);
        assert.equal(resThread.body.data[1].threadOrder, 1);
    });
});
