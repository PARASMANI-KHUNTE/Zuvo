const express = require("express");
const router = express.Router();
const { authenticate, optionalAuth } = require("@zuvo/shared");
const {
    createStory,
    getStoryFeed,
    viewStory,
    getStoryViewers,
    reactStory,
    replyToStory,
    deleteStory,
    getHighlights,
    createHighlight,
    deleteHighlight,
} = require("../controllers/stories");

router.get("/highlights/:userId", optionalAuth, getHighlights);
router.post("/highlights", authenticate, createHighlight);
router.delete("/highlights/:id", authenticate, deleteHighlight);

router.get("/feed", authenticate, getStoryFeed);
router.post("/", authenticate, createStory);
router.post("/:id/view", authenticate, viewStory);
router.get("/:id/viewers", authenticate, getStoryViewers);
router.post("/:id/react", authenticate, reactStory);
router.post("/:id/reply", authenticate, replyToStory);
router.delete("/:id", authenticate, deleteStory);

module.exports = router;
