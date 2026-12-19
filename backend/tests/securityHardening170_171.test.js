const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const fs = require("node:fs");
const path = require("node:path");

const { models, communityVisibility } = require("@zuvo/shared");
const { getLiveKitConfig, verifyLiveKitWebhook } = require("../services/live/src/utils/livekitToken");
const streamController = require("../services/live/src/controllers/streamController");
const callController = require("../services/live/src/controllers/callController");
const orgController = require("../services/community-org/src/controllers/orgController");
const communityController = require("../services/community-org/src/controllers/communityController");
const marketplaceController = require("../services/marketplace/src/controllers/marketplaceController");
const { filterVisibleFeedItems } = require("../services/feed/src/filterFeedItems");

const LiveStream = models.LiveStream();
const Organization = models.Organization();
const OrganizationMember = models.OrganizationMember();
const Community = models.Community();
const CommunityMember = models.CommunityMember();
const Listing = models.Listing();
const Message = models.Message();
const User = models.User();
const Relationship = models.Relationship();
const Post = models.Post();
const HiddenPost = models.HiddenPost();

const OID_1 = "507f1f77bcf86cd799439011";
const OID_2 = "507f1f77bcf86cd799439012";
const OID_3 = "507f1f77bcf86cd799439013";
const OID_4 = "507f1f77bcf86cd799439014";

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

describe("Security Hardening #170 & #171 (LiveKit, Stream/Space, RBAC, Private Communities, Regex)", () => {
    const cleanups = [];

    afterEach(() => {
        while (cleanups.length) cleanups.pop()();
    });

    it("getLiveKitConfig fails closed in production when key/secret are unset", () => {
        assert.throws(
            () => getLiveKitConfig({ NODE_ENV: "production" }),
            /LIVEKIT_API_KEY and LIVEKIT_API_SECRET must be configured/
        );
    });

    it("verifyLiveKitWebhook requires a matching sha256 body digest", () => {
        const secret = "test-livekit-secret-value-123456";
        const key = "lk-test-key";
        const body = JSON.stringify({ event: "egress_ended", egressInfo: { roomName: "r1" } });
        const goodHash = crypto.createHash("sha256").update(body).digest("base64");
        const env = { NODE_ENV: "test", LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret };

        const noHashToken = jwt.sign({ iss: key }, secret);
        assert.equal(verifyLiveKitWebhook(body, `Bearer ${noHashToken}`, env).valid, false);

        const badHashToken = jwt.sign({ iss: key, sha256: "wrong-digest" }, secret);
        assert.equal(verifyLiveKitWebhook(body, `Bearer ${badHashToken}`, env).valid, false);

        const validToken = jwt.sign({ iss: key, sha256: goodHash }, secret);
        const res = verifyLiveKitWebhook(body, `Bearer ${validToken}`, env);
        assert.equal(res.valid, true);
        assert.equal(res.event.event, "egress_ended");
    });

    it("realtime server strips LiveKit token from room broadcasts for stream_events and space_events", () => {
        const src = fs.readFileSync(path.join(__dirname, "../services/realtime/server.js"), "utf8");
        assert.match(src, /const\s*\{\s*token,\s*\.\.\.publicPayload\s*\}\s*=\s*payload/);
        assert.match(src, /io\.to\(`user:\$\{payload\.userId\}`\)\.emit/);
        assert.match(src, /io\.to\(`user:\$\{payload\.targetUserId\}`\)\.emit/);
        assert.match(src, /joinedStreams/);
    });

    it("streamController rejects invalid ObjectIds, refuses ended stream token, and strips cohost token from HTTP response", async () => {
        const badRes = await callHandler(
            streamController.getStream,
            { params: { id: "not-an-id" }, user: { _id: OID_1 } },
            makeRes()
        );
        assert.equal(badRes.statusCode, 400);

        stub(LiveStream, "findOne", () => ({
            lean: async () => ({
                _id: OID_2,
                kind: "video_stream",
                status: "ended",
                hostId: OID_1,
                coHostIds: [],
                roomName: "stream_room",
            }),
        }), cleanups);
        stub(Relationship, "exists", async () => null, cleanups);
        stub(User, "findById", () => ({
            select: () => ({ lean: async () => ({ _id: OID_1, name: "Host" }) }),
        }), cleanups);

        const endedRes = await callHandler(
            streamController.getStream,
            { params: { id: OID_2 }, user: { _id: OID_1 } },
            makeRes()
        );
        assert.equal(endedRes.statusCode, 200);
        assert.equal(endedRes.body.data.token, null);
        assert.equal(endedRes.body.data.canPublish, false);

        const liveDoc = {
            _id: OID_2,
            hostId: OID_1,
            roomName: "stream_room",
            handRaisedIds: [OID_3],
            coHostIds: [],
            save: async () => {},
        };
        stub(LiveStream, "findOne", async () => liveDoc, cleanups);
        const cohostRes = await callHandler(
            streamController.approveCohost,
            { params: { id: OID_2 }, user: { _id: OID_1 }, body: { userId: OID_3, approve: true } },
            makeRes()
        );
        assert.equal(cohostRes.statusCode, 200);
        assert.equal(cohostRes.body.data.token, undefined);
    });

    it("callController rejects invalid ObjectIds and strips speaker token from HTTP response", async () => {
        const badRes = await callHandler(
            callController.updateSpaceSpeaker,
            { params: { id: "bad", userId: OID_2 }, user: { _id: OID_1 }, body: { action: "promote" } },
            makeRes()
        );
        assert.equal(badRes.statusCode, 400);

        const spaceDoc = {
            _id: OID_2,
            hostId: OID_1,
            roomName: "space_room",
            speakerIds: [OID_1],
            handRaisedIds: [OID_3],
            save: async () => {},
        };
        stub(LiveStream, "findOne", async () => spaceDoc, cleanups);
        const promoRes = await callHandler(
            callController.updateSpaceSpeaker,
            { params: { id: OID_2, userId: OID_3 }, user: { _id: OID_1 }, body: { action: "promote" } },
            makeRes()
        );
        assert.equal(promoRes.statusCode, 200);
        assert.equal(promoRes.body.data.token, undefined);
    });

    it("orgController blocks ADMIN from granting wildcard or org:roles permissions and from removing OWNER", async () => {
        const memberDoc = {
            _id: OID_4,
            orgId: OID_2,
            userId: OID_3,
            role: "ANALYST",
            status: "ACTIVE",
            permissions: [],
            save: async () => {},
        };
        stub(OrganizationMember, "findOne", async () => memberDoc, cleanups);

        const wildcardRes = await callHandler(
            orgController.updateOrgMemberRole,
            {
                user: { _id: OID_1 },
                orgContext: { orgId: OID_2, role: "ADMIN" },
                params: { userId: OID_3 },
                body: { permissions: ["*"] },
            },
            makeRes()
        );
        assert.equal(wildcardRes.statusCode, 403);

        const badPermRes = await callHandler(
            orgController.updateOrgMemberRole,
            {
                user: { _id: OID_1 },
                orgContext: { orgId: OID_2, role: "ADMIN" },
                params: { userId: OID_3 },
                body: { permissions: ["super:root"] },
            },
            makeRes()
        );
        assert.equal(badPermRes.statusCode, 400);

        const orgRolesRes = await callHandler(
            orgController.updateOrgMemberRole,
            {
                user: { _id: OID_1 },
                orgContext: { orgId: OID_2, role: "ADMIN" },
                params: { userId: OID_3 },
                body: { permissions: ["org:roles"] },
            },
            makeRes()
        );
        assert.equal(orgRolesRes.statusCode, 403);

        stub(OrganizationMember, "findOne", async () => ({ _id: OID_4, orgId: OID_2, userId: OID_3, role: "OWNER", status: "ACTIVE" }), cleanups);
        const removeOwnerRes = await callHandler(
            orgController.removeOrgMember,
            {
                user: { _id: OID_1 },
                orgContext: { orgId: OID_2, role: "ADMIN" },
                params: { userId: OID_3 },
            },
            makeRes()
        );
        assert.equal(removeOwnerRes.statusCode, 403);
    });

    it("orgController.listOrgs escapes regex metacharacters", async () => {
        let capturedFilter = null;
        stub(Organization, "find", (filter) => {
            capturedFilter = filter;
            return { sort: () => ({ limit: () => ({ lean: async () => [] }) }) };
        }, cleanups);

        const res = await callHandler(
            orgController.listOrgs,
            { query: { q: "(a+)+$" } },
            makeRes()
        );
        assert.equal(res.statusCode, 200);
        assert.equal(capturedFilter.$or[0].name.$regex, "\\(a\\+\\)\\+\\$");
    });

    it("communityController.getCommunityMembers blocks non-moderators from inspecting BANNED members", async () => {
        const res = await callHandler(
            communityController.getCommunityMembers,
            {
                communityContext: { communityId: OID_2, role: "MEMBER" },
                query: { status: "BANNED" },
            },
            makeRes()
        );
        assert.equal(res.statusCode, 403);
    });

    it("marketplaceController.respondToOffer enforces marketplace:manage org permission and validates lat/lng", async () => {
        stub(Message, "findById", async () => ({
            _id: OID_4,
            sender: OID_3,
            messageType: "offer",
            metadata: { listingId: OID_2, amount: 100, currency: "USD" },
            save: async () => {},
        }), cleanups);
        stub(Listing, "findById", async () => ({
            _id: OID_2,
            sellerId: OID_1,
            organizationId: OID_4,
            listingType: "sell",
            availability: "active",
            save: async () => {},
        }), cleanups);
        stub(OrganizationMember, "findOne", () => ({
            select: () => ({ lean: async () => ({ role: "ANALYST", permissions: [] }) }),
        }), cleanups);

        const deniedRes = await callHandler(
            marketplaceController.respondToOffer,
            { user: { _id: OID_4 }, params: { messageId: OID_4 }, body: { action: "accepted" } },
            makeRes()
        );
        assert.equal(deniedRes.statusCode, 403);

        const badGeoRes = await callHandler(
            marketplaceController.listListings,
            { query: { lat: "999", lng: "10" } },
            makeRes()
        );
        assert.equal(badGeoRes.statusCode, 400);
    });

    it("communityVisibility and filterVisibleFeedItems hide private community posts from non-members", async () => {
        const deps = {
            Community: {
                find: () => ({ select: () => ({ lean: async () => [{ _id: OID_2 }] }) }),
                findById: () => ({ select: () => ({ lean: async () => ({ visibility: "private" }) }) }),
            },
            CommunityMember: {
                find: () => ({ select: () => ({ lean: async () => [] }) }),
                exists: async () => null,
            },
        };

        const hidden = await communityVisibility.getHiddenPrivateCommunityIds(OID_1, { deps });
        assert.deepEqual(hidden, [OID_2]);
        assert.equal(await communityVisibility.canAccessCommunityContent(OID_2, OID_1, { deps }), false);
        assert.equal(await communityVisibility.canAccessCommunityContent(OID_2, OID_1, { isAdmin: true, deps }), true);

        const items = await filterVisibleFeedItems({
            items: [
                { _id: OID_3, author: OID_4, communityId: OID_2 },
                { _id: OID_1, author: OID_4, communityId: null },
            ],
            userId: OID_1,
            Post: { find: () => ({ select: () => ({ lean: async () => [] }) }) },
            HiddenPost: { find: () => ({ select: () => ({ lean: async () => [] }) }) },
            Community: deps.Community,
            CommunityMember: deps.CommunityMember,
        });
        assert.equal(items.length, 1);
        assert.equal(items[0]._id, OID_1);
    });
});
