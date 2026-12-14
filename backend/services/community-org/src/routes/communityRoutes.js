const express = require("express");
const router = express.Router();
const { authenticate, optionalAuth, contextAuth } = require("@zuvo/shared");
const communityController = require("../controllers/communityController");

const { resolveCommunityContext } = contextAuth;

router.route("/")
    .get(optionalAuth, communityController.listCommunities)
    .post(authenticate, communityController.createCommunity);

router.get("/:slugOrId", optionalAuth, resolveCommunityContext([], { rejectMuted: false }), communityController.getCommunity);
router.patch("/:slugOrId/settings", authenticate, resolveCommunityContext(["OWNER", "MODERATOR"]), communityController.updateCommunitySettings);
router.post("/:slugOrId/join", authenticate, communityController.joinCommunity);
router.post("/:slugOrId/leave", authenticate, resolveCommunityContext([], { requireActiveMember: true, rejectMuted: false }), communityController.leaveCommunity);

router.get("/:slugOrId/members", optionalAuth, resolveCommunityContext([], { rejectMuted: false }), communityController.getCommunityMembers);
router.patch("/:slugOrId/members/:userId", authenticate, resolveCommunityContext(["OWNER", "MODERATOR"]), communityController.moderateCommunityMember);

router.get("/:slugOrId/posts", optionalAuth, resolveCommunityContext([], { rejectMuted: false }), communityController.getCommunityPosts);
router.get("/:slugOrId/mod-queue", authenticate, resolveCommunityContext(["OWNER", "MODERATOR"]), communityController.getCommunityModQueue);
router.patch("/:slugOrId/posts/:postId/moderate", authenticate, resolveCommunityContext(["OWNER", "MODERATOR"]), communityController.moderateCommunityPost);

module.exports = router;
