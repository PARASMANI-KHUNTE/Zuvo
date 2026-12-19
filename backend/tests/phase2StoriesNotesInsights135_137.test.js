const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { models, internalServices } = require("@zuvo/shared");

const Story = models.Story();
const StoryView = models.StoryView();
const Note = models.Note();
const Relationship = models.Relationship();
const Conversation = models.Conversation();
const Message = models.Message();
const Post = models.Post();
const SavedPost = models.SavedPost();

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

describe("Phase 2B: Stories (#135), Notes/View-Once (#136), and Creator Insights (#137)", () => {
    const cleanups = [];

    afterEach(() => {
        while (cleanups.length) cleanups.pop()();
    });

    it("Story & Note models configure 24h TTL indexes and 60-char Note limit", () => {
        const storyIndexes = Story.schema.indexes();
        const ttlStoryIdx = storyIndexes.find(([, opts]) => opts?.expireAfterSeconds === 0);
        assert.ok(ttlStoryIdx, "Story must have TTL index with expireAfterSeconds: 0");

        const noteIndexes = Note.schema.indexes();
        const ttlNoteIdx = noteIndexes.find(([, opts]) => opts?.expireAfterSeconds === 0);
        assert.ok(ttlNoteIdx, "Note must have TTL index with expireAfterSeconds: 0");

        const longNote = new Note({
            author: "507f1f77bcf86cd799439011",
            content: "x".repeat(65),
        });
        assert.ok(longNote.validateSync()?.errors?.content, "Note > 60 chars must fail validation");
    });

    it("getStoryFeed filters blocked authors and replyToStory creates a DM message (#135)", async () => {
        const viewerId = "507f1f77bcf86cd799439011";
        const friendId = "507f1f77bcf86cd799439012";
        const blockedId = "507f1f77bcf86cd799439099";

        const origRelFind = Relationship.find;
        const origRelExists = Relationship.exists;
        const origStoryFind = Story.find;
        const origStoryFindOne = Story.findOne;
        const origStoryViewFind = StoryView.find;
        const origGetProfiles = internalServices.getUsersProfiles;
        const origGetProfile = internalServices.getUserProfile;
        const origConvFindOne = Conversation.findOne;
        const origConvCreate = Conversation.create;
        const origConvUpdate = Conversation.findByIdAndUpdate;
        const origMsgCreate = Message.create;
        cleanups.push(() => {
            Relationship.find = origRelFind;
            Relationship.exists = origRelExists;
            Story.find = origStoryFind;
            Story.findOne = origStoryFindOne;
            StoryView.find = origStoryViewFind;
            internalServices.getUsersProfiles = origGetProfiles;
            internalServices.getUserProfile = origGetProfile;
            Conversation.findOne = origConvFindOne;
            Conversation.create = origConvCreate;
            Conversation.findByIdAndUpdate = origConvUpdate;
            Message.create = origMsgCreate;
        });

        Relationship.find = () => ({
            select: () => ({
                lean: async () => [
                    { follower: viewerId, following: friendId, status: "following", muted: false },
                    { follower: viewerId, following: blockedId, status: "blocked", muted: false },
                ],
            }),
        });
        Story.find = (filter) => {
            const blockedList = filter.author?.$nin || [];
            assert.ok(blockedList.includes(blockedId));
            return {
                sort: () => ({
                    lean: async () => [
                        {
                            _id: "507f1f77bcf86cd799439071",
                            author: friendId,
                            privacy: "followers",
                            caption: "Hello!",
                            expiresAt: new Date(Date.now() + 3600 * 1000),
                        },
                    ],
                }),
            };
        };
        StoryView.find = () => ({ select: () => ({ lean: async () => [] }) });
        internalServices.getUsersProfiles = async () => [{ _id: friendId, username: "friend", name: "Friend" }];

        const storiesController = require("../services/interactions/src/controllers/stories");
        const feedRes = makeRes();
        await callHandler(storiesController.getStoryFeed, { user: { id: viewerId } }, feedRes);
        assert.equal(feedRes.statusCode, 200);
        assert.equal(feedRes.body.data.length, 1);
        assert.equal(feedRes.body.data[0].hasUnseen, true);

        // replyToStory creates DM preview
        Story.findOne = () => ({
            select: () => ({
                lean: async () => ({
                    _id: "507f1f77bcf86cd799439071",
                    author: friendId,
                    caption: "Hello!",
                    media: { url: "https://cdn.example/s.jpg", type: "image", publicId: "p1" },
                }),
            }),
        });
        Relationship.exists = async () => false;
        Conversation.findOne = () => ({ select: () => ({ lean: async () => null }) });
        Conversation.create = async () => ({ _id: "507f1f77bcf86cd799439081" });
        Conversation.findByIdAndUpdate = async () => ({});
        Message.create = async (doc) => ({
            ...doc,
            _id: "507f1f77bcf86cd799439082",
            toObject() {
                return { ...this };
            },
        });
        internalServices.getUserProfile = async () => ({ _id: viewerId, username: "me" });

        const replyRes = makeRes();
        await callHandler(
            storiesController.replyToStory,
            { user: { id: viewerId }, params: { id: "507f1f77bcf86cd799439071" }, body: { content: "Awesome!" } },
            replyRes
        );
        assert.equal(replyRes.statusCode, 201);
        assert.equal(replyRes.body.data.message.systemEvent.type, "story_reply");
    });

    it("consumeViewOnce allows first view and rejects replay with 410 Gone (#136)", async () => {
        const viewerId = "507f1f77bcf86cd799439011";
        const msgId = "507f1f77bcf86cd799439091";
        const convId = "507f1f77bcf86cd799439092";
        let viewedOnce = false;

        const origMsgFindById = Message.findById;
        const origMsgUpdate = Message.findOneAndUpdate;
        const origConvFindById = Conversation.findById;
        cleanups.push(() => {
            Message.findById = origMsgFindById;
            Message.findOneAndUpdate = origMsgUpdate;
            Conversation.findById = origConvFindById;
        });

        Message.findById = () => ({
            select: () => ({
                lean: async () => ({
                    _id: msgId,
                    conversationId: convId,
                    viewOnce: true,
                    viewedBy: viewedOnce ? [viewerId] : [],
                    attachments: [{ url: "https://cdn.example/secret.jpg", fileType: "image" }],
                    content: "Secret snap",
                }),
            }),
        });
        Conversation.findById = () => ({
            select: () => ({
                lean: async () => ({ _id: convId, participants: [viewerId, "507f1f77bcf86cd799439012"] }),
            }),
        });
        Message.findOneAndUpdate = () => ({
            select: () => ({
                lean: async () => {
                    if (viewedOnce) return null;
                    viewedOnce = true;
                    return { _id: msgId, viewedBy: [viewerId] };
                },
            }),
        });

        const chatController = require("../services/chat/src/controllers/chat");
        const r1 = makeRes();
        await callHandler(chatController.consumeViewOnce, { user: { id: viewerId }, params: { messageId: msgId } }, r1);
        assert.equal(r1.statusCode, 200);
        assert.equal(r1.body.data.attachments[0].url, "https://cdn.example/secret.jpg");

        const r2 = makeRes();
        await callHandler(chatController.consumeViewOnce, { user: { id: viewerId }, params: { messageId: msgId } }, r2);
        assert.equal(r2.statusCode, 410);
    });

    it("getPostInsights enforces author-only 403 and computes metrics for owner (#137)", async () => {
        const postId = "507f1f77bcf86cd7994390a1";
        const ownerId = "507f1f77bcf86cd799439011";
        const otherId = "507f1f77bcf86cd799439099";

        const origPostFindById = Post.findById;
        const origSaveCount = SavedPost.countDocuments;
        cleanups.push(() => {
            Post.findById = origPostFindById;
            SavedPost.countDocuments = origSaveCount;
        });

        Post.findById = () => ({
            select: () => ({
                lean: async () => ({
                    _id: postId,
                    title: "Insights Test",
                    postType: "article",
                    author: ownerId,
                    likesCount: 10,
                    commentsCount: 4,
                    repostsCount: 2,
                }),
            }),
        });
        SavedPost.countDocuments = async () => 5;

        const blogController = require("../services/blog/src/controllers/blog");
        const forbiddenRes = makeRes();
        await callHandler(blogController.getPostInsights, { user: { id: otherId, role: "user" }, params: { id: postId } }, forbiddenRes);
        assert.equal(forbiddenRes.statusCode, 403);

        const okRes = makeRes();
        await callHandler(blogController.getPostInsights, { user: { id: ownerId, role: "user" }, params: { id: postId } }, okRes);
        assert.equal(okRes.statusCode, 200);
        assert.equal(okRes.body.data.savesCount, 5);
        assert.equal(okRes.body.data.likesCount, 10);
    });
});
