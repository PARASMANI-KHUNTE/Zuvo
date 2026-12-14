const express = require("express");
const router = express.Router();
const { addComment, editComment, deleteComment, toggleLike, toggleCommentLike, generateShareLink, toggleFollow, getRelationships, getFollowers, getFollowing, getFollowRequests, handleFollowRequest, getComments, getReplies, savePost, getSavedPosts, getLikedPosts, hidePost, toggleBlockUser, toggleMuteUser, getBlockedUsers, reportContent, getAdminReports, reviewAdminReport, endorseSkill, getSkillEndorsements, createRecommendation, getRecommendations, deleteRecommendation } = require("../controllers/interactions");
const { authenticate, authorize, optionalAuth } = require("@zuvo/shared");

router.post("/comments", authenticate, addComment);
router.put("/comments/:commentId", authenticate, editComment);
router.delete("/comments/:commentId", authenticate, deleteComment);
router.post("/comments/like", authenticate, toggleCommentLike);
router.get("/comments/:postId", getComments);
router.get("/comments/replies/:commentId", getReplies);
router.post("/like", authenticate, toggleLike);
router.get("/share/:postId", generateShareLink);
router.post("/follow", authenticate, toggleFollow);
router.get("/relationships/requests", authenticate, getFollowRequests);
router.put("/relationships/requests/:requestId/:action", authenticate, handleFollowRequest);
router.get("/relationships/:userId", optionalAuth, getRelationships);
router.get("/relationships/:userId/followers", optionalAuth, getFollowers);
router.get("/relationships/:userId/following", optionalAuth, getFollowing);

router.post("/save", authenticate, savePost);
router.get("/saved", authenticate, getSavedPosts);
router.get("/liked-posts/:userId", getLikedPosts);
router.post("/hide", authenticate, hidePost);
router.post("/block", authenticate, toggleBlockUser);
router.post("/mute", authenticate, toggleMuteUser);
router.get("/blocked", authenticate, getBlockedUsers);
router.post("/report", authenticate, reportContent);
router.get("/admin/reports", authenticate, authorize("admin"), getAdminReports);
router.patch("/admin/reports/:id", authenticate, authorize("admin"), reviewAdminReport);

router.post("/endorse", authenticate, endorseSkill);
router.get("/endorsements/:userId", optionalAuth, getSkillEndorsements);
router.post("/recommendations", authenticate, createRecommendation);
router.get("/recommendations/:userId", getRecommendations);
router.delete("/recommendations/:id", authenticate, deleteRecommendation);

module.exports = router;
