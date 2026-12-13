const express = require("express");
const router = express.Router();
const { authenticate } = require("@zuvo/shared");
const {
    getConversations,
    getOrCreateConversation,
    getMessages,
    createGroup,
    sendMessage, // HTTP fallback or for file uploads
    getSmartReplies,
    getChatThemes,
    updateConversationTheme,
    reactToMessage,
    getNotes,
    upsertNote,
    deleteNote,
    updateEphemeralMode,
    consumeViewOnce,
    reportScreenshot,
} = require("../controllers/chat");

router.use(authenticate);

router.get("/notes", getNotes);
router.post("/notes", upsertNote);
router.delete("/notes", deleteNote);
router.get("/themes", getChatThemes);
router.get("/conversations", getConversations);
router.put("/conversations/:conversationId/theme", updateConversationTheme);
router.put("/conversations/:conversationId/ephemeral", updateEphemeralMode);
router.post("/conversations/:conversationId/screenshot", reportScreenshot);
router.get("/conversation/user/:userId", getOrCreateConversation);
router.get("/messages/:conversationId", getMessages);
router.get("/messages/:conversationId/smart-replies", getSmartReplies);
router.post("/messages/:messageId/react", reactToMessage);
router.post("/messages/:messageId/view-once", consumeViewOnce);
router.post("/groups", createGroup);
router.post("/message", sendMessage);

module.exports = router;
