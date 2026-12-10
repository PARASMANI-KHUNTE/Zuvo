const express = require("express");
const router = express.Router();
const { authenticate } = require("@zuvo/shared");
const {
    getConversations,
    getOrCreateConversation,
    getMessages,
    createGroup,
    sendMessage, // HTTP fallback or for file uploads
    getSmartReplies
} = require("../controllers/chat");

router.use(authenticate);

router.get("/conversations", getConversations);
router.get("/conversation/user/:userId", getOrCreateConversation);
router.get("/messages/:conversationId", getMessages);
router.get("/messages/:conversationId/smart-replies", getSmartReplies);
router.post("/groups", createGroup);
router.post("/message", sendMessage);

module.exports = router;
