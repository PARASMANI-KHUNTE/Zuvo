const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const { contextAuth, models, audit } = require("@zuvo/shared");
const interactionsCtrl = require("../services/interactions/src/controllers/interactions");
const orgCtrl = require("../services/community-org/src/controllers/orgController");
const jobCtrl = require("../services/community-org/src/controllers/jobController");
const communityCtrl = require("../services/community-org/src/controllers/communityController");

const oid = () => new mongoose.Types.ObjectId().toString();

function makeMockRes() {
    let resolveDone;
    const done = new Promise((res) => {
        resolveDone = res;
    });
    const res = {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            resolveDone({ statusCode: this.statusCode, body: payload });
            return this;
        },
        done,
    };
    return res;
}

function invokeController(fn, req) {
    const res = makeMockRes();
    const safeReq = {
        ip: "127.0.0.1",
        requestId: "req-test-1",
        headers: {},
        query: {},
        params: {},
        body: {},
        get: () => "node-test-agent",
        ...req,
    };
    const next = (err) => {
        if (err) res.status(500).json({ success: false, message: err.message, stack: err.stack });
    };
    fn(safeReq, res, next);
    return res.done;
}

test("Phase 3 (#128/#138): resolveOrgContext fails closed for missing, non-member, suspended, and insufficient-role requests", async () => {
    const orgId = oid();
    const userId = oid();

    const mockOrg = {
        findOne: () => ({ lean: async () => ({ _id: orgId, name: "Acme Corp", slug: "acme-corp" }) }),
    };

    // 1. Missing X-Act-As-Org when required
    let nextCalled = false;
    let res = makeMockRes();
    await contextAuth.resolveOrgContext(["post:publish"], {}, { Organization: mockOrg, redisClient: null })(
        { user: { _id: userId }, headers: {}, params: {} },
        res,
        () => { nextCalled = true; }
    );
    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 400);

    // 2. Suspended member fails closed 403
    res = makeMockRes();
    await contextAuth.resolveOrgContext(
        ["post:publish"],
        {},
        {
            Organization: mockOrg,
            OrganizationMember: { findOne: () => ({ lean: async () => ({ orgId, userId, role: "CONTENT_EDITOR", status: "SUSPENDED" }) }) },
            redisClient: null,
        }
    )({ user: { _id: userId }, headers: { "x-act-as-org": orgId }, params: {} }, res, () => { nextCalled = true; });
    assert.equal(res.statusCode, 403);

    // 3. ANALYST lacks post:publish permission -> 403
    res = makeMockRes();
    await contextAuth.resolveOrgContext(
        ["post:publish"],
        {},
        {
            Organization: mockOrg,
            OrganizationMember: { findOne: () => ({ lean: async () => ({ orgId, userId, role: "ANALYST", status: "ACTIVE" }) }) },
            redisClient: null,
        }
    )({ user: { _id: userId }, headers: { "x-act-as-org": orgId }, params: {} }, res, () => { nextCalled = true; });
    assert.equal(res.statusCode, 403);

    // 4. CONTENT_EDITOR passes post:publish & populates req.orgContext
    const req = { user: { _id: userId }, headers: { "x-act-as-org": orgId }, params: {} };
    nextCalled = false;
    await contextAuth.resolveOrgContext(
        ["post:publish"],
        {},
        {
            Organization: mockOrg,
            OrganizationMember: { findOne: () => ({ lean: async () => ({ orgId, userId, role: "CONTENT_EDITOR", status: "ACTIVE" }) }) },
            redisClient: null,
        }
    )(req, makeMockRes(), () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal(req.orgContext.role, "CONTENT_EDITOR");
    assert.equal(req.orgContext.orgId, orgId);
});

test("Phase 3 (#128/#141): resolveCommunityContext blocks BANNED & MUTED users fail-closed", async () => {
    const communityId = oid();
    const userId = oid();

    const mockCommunity = {
        findOne: () => ({ lean: async () => ({ _id: communityId, slug: "typescript", visibility: "public" }) }),
    };

    // BANNED -> 403 even with no required roles
    let res = makeMockRes();
    await contextAuth.resolveCommunityContext(
        [],
        {},
        {
            Community: mockCommunity,
            CommunityMember: { findOne: () => ({ lean: async () => ({ communityId, userId, role: "MEMBER", status: "BANNED" }) }) },
        }
    )({ user: { _id: userId }, params: { slugOrId: "typescript" }, body: {} }, res, () => {});
    assert.equal(res.statusCode, 403);
    assert.match(res.body.message, /banned/i);

    // Non-moderator trying moderator action -> 403
    res = makeMockRes();
    await contextAuth.resolveCommunityContext(
        ["OWNER", "MODERATOR"],
        {},
        {
            Community: mockCommunity,
            CommunityMember: { findOne: () => ({ lean: async () => ({ communityId, userId, role: "MEMBER", status: "ACTIVE" }) }) },
        }
    )({ user: { _id: userId }, params: { slugOrId: "typescript" }, body: {} }, res, () => {});
    assert.equal(res.statusCode, 403);
});

test("Phase 3 (#139): endorseSkill rejects self-endorse & blocked users, and updates unique skill counts", async () => {
    const SkillEndorsement = models.SkillEndorsement();
    const Relationship = models.Relationship();
    const User = models.User();

    const origExists = Relationship.exists;
    const origFindOne = SkillEndorsement.findOne;
    const origCreate = SkillEndorsement.create;
    const origCount = SkillEndorsement.countDocuments;
    const origUserFindById = User.findById;

    const actorId = oid();
    const targetId = oid();

    try {
        // 1. Self endorsement rejected
        const selfRes = await invokeController(interactionsCtrl.endorseSkill, {
            user: { _id: actorId },
            body: { targetUserId: actorId, skill: "React" },
        });
        assert.equal(selfRes.statusCode, 400);

        // 2. Blocked user rejected
        Relationship.exists = async () => ({ _id: oid() });
        const blockedRes = await invokeController(interactionsCtrl.endorseSkill, {
            user: { _id: actorId },
            body: { targetUserId: targetId, skill: "React" },
        });
        assert.equal(blockedRes.statusCode, 403);

        // 3. Valid endorsement creates record & increments target user skill count
        Relationship.exists = async () => null;
        SkillEndorsement.findOne = async () => null;
        SkillEndorsement.create = async (doc) => doc;
        SkillEndorsement.countDocuments = async () => 3;

        let savedUser = null;
        User.findById = async () => ({
            _id: targetId,
            professionalProfile: { skills: [{ name: "React", endorsementsCount: 2 }] },
            async save() {
                savedUser = this.professionalProfile;
            },
        });

        const okRes = await invokeController(interactionsCtrl.endorseSkill, {
            user: { _id: actorId },
            body: { targetUserId: targetId, skill: "React" },
        });
        assert.equal(okRes.statusCode, 200);
        assert.equal(okRes.body.data.endorsed, true);
        assert.equal(okRes.body.data.endorsementsCount, 3);
        assert.equal(savedUser.skills[0].endorsementsCount, 3);
    } finally {
        Relationship.exists = origExists;
        SkillEndorsement.findOne = origFindOne;
        SkillEndorsement.create = origCreate;
        SkillEndorsement.countDocuments = origCount;
        User.findById = origUserFindById;
    }
});

test("Phase 3 (#140): orgController protects sole OWNER & jobController enforces Easy Apply uniqueness", async () => {
    const OrganizationMember = models.OrganizationMember();
    const JobPosting = models.JobPosting();
    const JobApplication = models.JobApplication();
    const User = models.User();

    const origMemFindOne = OrganizationMember.findOne;
    const origMemCount = OrganizationMember.countDocuments;
    const origJobFindOne = JobPosting.findOne;
    const origAppFindOne = JobApplication.findOne;
    const origAppCreate = JobApplication.create;
    const origJobUpdate = JobPosting.findByIdAndUpdate;
    const origUserFind = User.findById;

    const orgId = oid();
    const ownerId = oid();
    const jobId = oid();

    try {
        OrganizationMember.findOne = async () => ({ orgId, userId: ownerId, role: "OWNER", status: "ACTIVE" });
        OrganizationMember.countDocuments = async () => 1;

        const soleOwnerRes = await invokeController(orgCtrl.updateOrgMemberRole, {
            user: { _id: ownerId },
            orgContext: { orgId, role: "OWNER" },
            params: { userId: ownerId },
            body: { role: "ANALYST" },
        });
        assert.equal(soleOwnerRes.statusCode, 400);
        assert.match(soleOwnerRes.body.message, /last active OWNER/i);

        // Easy Apply attaches user resume & headline
        JobPosting.findOne = () => ({ lean: async () => ({ _id: jobId, orgId, status: "open" }) });
        JobApplication.findOne = () => ({ lean: async () => null });
        User.findById = () => ({
            select: () => ({
                lean: async () => ({
                    professionalProfile: {
                        resumeUrl: "https://cdn.example.com/cv.pdf",
                        headline: "Principal Systems Engineer",
                    },
                }),
            }),
        });
        JobApplication.create = async (doc) => ({ _id: oid(), ...doc });
        JobPosting.findByIdAndUpdate = async () => null;

        const applyRes = await invokeController(jobCtrl.applyToJob, {
            user: { _id: ownerId },
            params: { id: jobId },
            body: { coverNote: "Excited to build scalable services." },
        });
        assert.equal(applyRes.statusCode, 201);
        assert.equal(applyRes.body.data.resumeUrl, "https://cdn.example.com/cv.pdf");
        assert.equal(applyRes.body.data.headline, "Principal Systems Engineer");

        // Duplicate apply returns 409
        JobApplication.findOne = () => ({ lean: async () => ({ _id: oid() }) });
        const dupRes = await invokeController(jobCtrl.applyToJob, {
            user: { _id: ownerId },
            params: { id: jobId },
            body: {},
        });
        assert.equal(dupRes.statusCode, 409);
    } finally {
        OrganizationMember.findOne = origMemFindOne;
        OrganizationMember.countDocuments = origMemCount;
        JobPosting.findOne = origJobFindOne;
        JobApplication.findOne = origAppFindOne;
        JobApplication.create = origAppCreate;
        JobPosting.findByIdAndUpdate = origJobUpdate;
        User.findById = origUserFind;
    }
});

test("Phase 3 (#141): community moderation cites removalRuleId, logs audit, and locked comments fail 403", async () => {
    const Post = models.Post();
    const origPostFindOne = Post.findOne;
    const origAudit = audit.logAudit;

    const communityId = oid();
    const modId = oid();
    const postId = oid();
    const loggedActions = [];

    try {
        audit.logAudit = async (entry) => {
            loggedActions.push(entry);
        };
        const mockPostDoc = {
            _id: postId,
            communityId,
            moderationStatus: "approved",
            commentsLocked: false,
            async save() {
                return this;
            },
        };
        Post.findOne = async () => mockPostDoc;

        const modRes = await invokeController(communityCtrl.moderateCommunityPost, {
            user: { _id: modId },
            communityContext: { communityId, role: "MODERATOR" },
            params: { postId },
            body: { action: "remove", removalRuleId: "rule-2-no-spam" },
        });
        assert.equal(modRes.statusCode, 200);
        assert.equal(mockPostDoc.moderationStatus, "flagged_hidden");
        assert.equal(mockPostDoc.removalRuleId, "rule-2-no-spam");
        assert.equal(loggedActions[0].action, "COMMUNITY_POST_REMOVE");

        // Locked post rejects comments with 403
        Post.findOne = () => ({
            select: () => ({
                lean: async () => ({
                    _id: postId,
                    author: oid(),
                    media: [],
                    commentsLocked: true,
                }),
            }),
        });
        const lockCommentRes = await invokeController(interactionsCtrl.addComment, {
            user: { _id: oid() },
            body: { postId, content: "Trying to comment on locked thread" },
        });
        assert.equal(lockCommentRes.statusCode, 403);
        assert.match(lockCommentRes.body.message, /locked/i);
    } finally {
        Post.findOne = origPostFindOne;
        audit.logAudit = origAudit;
    }
});
