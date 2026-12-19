const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { models, internalServices } = require("@zuvo/shared");
const storiesController = require("../services/interactions/src/controllers/stories");
const chatController = require("../services/chat/src/controllers/chat");
const workspaceController = require("../services/auth/src/controllers/workspace");
const blogController = require("../services/blog/src/controllers/blog");
const marketplaceController = require("../services/marketplace/src/controllers/marketplaceController");
const communityController = require("../services/community-org/src/controllers/communityController");

const Relationship = models.Relationship();
const Story = models.Story();
const StoryView = models.StoryView();
const Note = models.Note();
const Post = models.Post();
const SavedPost = models.SavedPost();
const Message = models.Message();
const Listing = models.Listing();
const SellerReview = models.SellerReview();
const User = models.User();
const CommunityMember = models.CommunityMember();

const OID_1 = "507f1f77bcf86cd799439011";
const OID_2 = "507f1f77bcf86cd799439012";
const OID_3 = "507f1f77bcf86cd799439013";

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

function stub(obj, method, impl, cleanups) {
    const orig = obj[method];
    obj[method] = impl;
    cleanups.push(() => {
        obj[method] = orig;
    });
}

describe("Data Integrity & Resilience Fixes #173", () => {
    const cleanups = [];

    afterEach(() => {
        while (cleanups.length) cleanups.pop()();
    });

    it("stories, notes, and creator insights use Relationship.status='following' (not 'accepted')", async () => {
        stub(Relationship, "find", () => ({
            select: () => ({
                lean: async () => [{ follower: OID_1, following: OID_2, status: "following", muted: false }],
            }),
        }), cleanups);
        stub(Story, "find", () => ({
            sort: () => ({
                lean: async () => [
                    { _id: OID_3, author: OID_2, privacy: "followers", caption: "hi", expiresAt: new Date(Date.now() + 3600e3) },
                ],
            }),
        }), cleanups);
        stub(StoryView, "find", () => ({ select: () => ({ lean: async () => [] }) }), cleanups);
        stub(internalServices, "getUsersProfiles", async () => [{ _id: OID_2, name: "Friend", username: "friend" }], cleanups);

        const storyRes = await callHandler(storiesController.getStoryFeed, { user: { _id: OID_1 } }, makeRes());
        assert.equal(storyRes.statusCode, 200);
        assert.equal(storyRes.body.data.length, 1);

        let capturedNoteFilter = null;
        stub(Note, "find", (filter) => {
            capturedNoteFilter = filter;
            return { sort: () => ({ lean: async () => [] }) };
        }, cleanups);
        const noteRes = await callHandler(chatController.getNotes, { user: { _id: OID_1 } }, makeRes());
        assert.equal(noteRes.statusCode, 200);
        assert.ok(capturedNoteFilter.author.$in.includes(OID_2));

        let capturedRelCountFilter = null;
        stub(Post, "find", () => ({ select: () => ({ sort: () => ({ lean: async () => [] }) }) }), cleanups);
        stub(SavedPost, "countDocuments", async () => 0, cleanups);
        stub(Relationship, "countDocuments", async (filter) => {
            capturedRelCountFilter = filter;
            return 7;
        }, cleanups);
        const insRes = await callHandler(workspaceController.getCreatorInsights, { user: { _id: OID_1 }, query: {} }, makeRes());
        assert.equal(insRes.statusCode, 200);
        assert.equal(capturedRelCountFilter.status, "following");
        assert.equal(insRes.body.data.followersCount, 7);
    });

    it("blogController.getThread rejects flagged_hidden root posts and repostPost deduplicates bare reposts", async () => {
        stub(Post, "findById", () => ({
            select: () => ({ lean: async () => ({ _id: OID_2, status: "published", moderationStatus: "flagged_hidden" }) }),
        }), cleanups);
        const threadRes = await callHandler(blogController.getThread, { params: { id: OID_2 }, user: { _id: OID_1 } }, makeRes());
        assert.equal(threadRes.statusCode, 404);

        const src = fs.readFileSync(path.join(__dirname, "../services/blog/src/controllers/blog.js"), "utf8");
        assert.match(src, /authorType: createPayload\.authorType/);
        assert.match(src, /duplicate: true/);
        assert.match(src, /dwellHash\?\.sessions \|\| dwellHash\?\.views/);
    });

    it("marketplaceController.respondToOffer rejects already-resolved offers and non-active listings", async () => {
        stub(Message, "findById", async () => ({
            _id: OID_3,
            sender: OID_2,
            messageType: "offer",
            metadata: { listingId: OID_2, amount: 50, offerStatus: "accepted" },
            save: async () => {},
        }), cleanups);
        stub(Listing, "findById", async () => ({
            _id: OID_2,
            sellerId: OID_1,
            organizationId: null,
            availability: "active",
            listingType: "sell",
            save: async () => {},
        }), cleanups);

        const dupRes = await callHandler(
            marketplaceController.respondToOffer,
            { user: { _id: OID_1 }, params: { messageId: OID_3 }, body: { action: "accepted" } },
            makeRes()
        );
        assert.equal(dupRes.statusCode, 409);

        stub(Message, "findById", async () => ({
            _id: OID_3,
            sender: OID_2,
            messageType: "offer",
            metadata: { listingId: OID_2, amount: 50, offerStatus: "pending" },
            save: async () => {},
        }), cleanups);
        stub(Listing, "findById", async () => ({
            _id: OID_2,
            sellerId: OID_1,
            organizationId: null,
            availability: "sold",
            listingType: "sell",
            save: async () => {},
        }), cleanups);
        const soldRes = await callHandler(
            marketplaceController.respondToOffer,
            { user: { _id: OID_1 }, params: { messageId: OID_3 }, body: { action: "accepted" } },
            makeRes()
        );
        assert.equal(soldRes.statusCode, 409);
    });

    it("marketplaceController.getListing aggregates ratings across all reviews", async () => {
        stub(Listing, "findOne", () => ({
            lean: async () => ({ _id: OID_2, sellerId: OID_1, moderationStatus: "approved", savedBy: [] }),
        }), cleanups);
        stub(User, "findById", () => ({ select: () => ({ lean: async () => ({ _id: OID_1 }) }) }), cleanups);
        stub(SellerReview, "find", () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) }), cleanups);
        stub(SellerReview, "aggregate", async () => [{ _id: OID_1, avgRating: 4.666, reviewsCount: 42 }], cleanups);
        stub(Listing, "findByIdAndUpdate", () => ({ catch: async () => null }), cleanups);

        const res = await callHandler(marketplaceController.getListing, { params: { slugOrId: OID_2 }, user: null }, makeRes());
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.data.sellerStats.avgRating, 4.7);
        assert.equal(res.body.data.sellerStats.reviewsCount, 42);
    });

    it("communityController.moderateCommunityMember rejects invalid mutedHours", async () => {
        stub(CommunityMember, "findOne", async () => ({
            _id: OID_3,
            role: "MEMBER",
            status: "ACTIVE",
            save: async () => {},
        }), cleanups);

        const res = await callHandler(
            communityController.moderateCommunityMember,
            {
                user: { _id: OID_1 },
                communityContext: { communityId: OID_2, role: "OWNER" },
                params: { userId: OID_2 },
                body: { status: "MUTED", mutedHours: -5 },
            },
            makeRes()
        );
        assert.equal(res.statusCode, 400);
    });

    it("internalServices isolates AI/ML calls in a dedicated circuit breaker", () => {
        const status = internalServices.getCircuitStatus();
        assert.ok(status.aiMlBreaker, "aiMlBreaker should exist independently from postBreaker");
        assert.notEqual(internalServices._aiMlBreaker, internalServices._httpPostBreaker);
    });

    it("worker uses includeAllStates for GDPR scrub, writes dwell sessions, and exits on fatal startup error", () => {
        const workerSrc = fs.readFileSync(path.join(__dirname, "../services/worker/server.js"), "utf8");
        assert.match(workerSrc, /includeAllStates:\s*true/);
        assert.match(workerSrc, /hIncrBy\(`post:dwell:\$\{ev\.postId\}`,\s*"sessions",\s*1\)/);
        assert.match(workerSrc, /process\.exit\(1\)/);
    });

    it("search service maps getUsersProfiles array for Explore sellerMap and checks muted flag", () => {
        const searchSrc = fs.readFileSync(path.join(__dirname, "../services/search/server.js"), "utf8");
        assert.match(searchSrc, /\{\s*muted:\s*true\s*\}/);
        assert.match(searchSrc, /Array\.isArray\(sellerProfiles\)/);
    });
});
