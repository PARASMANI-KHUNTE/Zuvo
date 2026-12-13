const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { models, internalServices, chatThemes } = require("@zuvo/shared");

const ConversationModel = models.Conversation();
const MessageModel = models.Message();
const RelationshipModel = models.Relationship();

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

describe("Per-chat themes, reactions, quote replies, and voice notes (#133)", () => {
    const cleanups = [];

    afterEach(() => {
        while (cleanups.length) cleanups.pop()();
    });

    it("normalizes chat themes with safe defaults and hex color validation", () => {
        const normalized = chatThemes.normalizeChatTheme({
            presetId: "midnight_ocean",
            accentColor: "#38bdf8",
            quickEmoji: "💎",
        });
        assert.equal(normalized.presetId, "midnight_ocean");
        assert.equal(normalized.accentColor, "#38BDF8");
        assert.equal(normalized.quickEmoji, "💎");

        const fallback = chatThemes.normalizeChatTheme({
            presetId: "non_existent",
            senderBubbleColor: "javascript:alert(1)",
        });
        assert.equal(fallback.presetId, "default");
        assert.equal(fallback.senderBubbleColor, "#FFFFFF");
    });

    it("updateConversationTheme blocks non-participants (403) and saves theme + system notice for participants", async () => {
        const convId = "507f1f77bcf86cd799439011";
        const actorId = "507f1f77bcf86cd799439012";
        const strangerId = "507f1f77bcf86cd799439099";

        const origFindById = ConversationModel.findById;
        const origFindByIdAndUpdate = ConversationModel.findByIdAndUpdate;
        const origMsgCreate = MessageModel.create;
        const origGetProfile = internalServices.getUserProfile;
        cleanups.push(() => {
            ConversationModel.findById = origFindById;
            ConversationModel.findByIdAndUpdate = origFindByIdAndUpdate;
            MessageModel.create = origMsgCreate;
            internalServices.getUserProfile = origGetProfile;
        });

        ConversationModel.findById = () => ({
            select: () => ({
                lean: async () => ({
                    _id: convId,
                    participants: [actorId, "507f1f77bcf86cd799439013"],
                    theme: chatThemes.CHAT_THEME_PRESETS.default,
                }),
            }),
        });
        let updatedPayload = null;
        ConversationModel.findByIdAndUpdate = async (_id, update) => {
            if (update?.theme) updatedPayload = update;
            return { _id };
        };
        MessageModel.create = async (doc) => ({
            ...doc,
            _id: "507f1f77bcf86cd799439055",
            toObject() {
                return { ...this };
            },
        });
        internalServices.getUserProfile = async () => ({ _id: actorId, username: "paras", name: "Paras" });

        const controller = require("../services/chat/src/controllers/chat");

        const resForbidden = makeRes();
        await callHandler(
            controller.updateConversationTheme,
            { user: { id: strangerId }, params: { conversationId: convId }, body: { presetId: "sunset_glow" } },
            resForbidden
        );
        assert.equal(resForbidden.statusCode, 403);

        const resOk = makeRes();
        await callHandler(
            controller.updateConversationTheme,
            { user: { id: actorId }, params: { conversationId: convId }, body: { presetId: "sunset_glow" } },
            resOk
        );
        assert.equal(resOk.statusCode, 200);
        assert.equal(resOk.body.data.theme.presetId, "sunset_glow");
        assert.equal(updatedPayload.theme.presetId, "sunset_glow");
        assert.equal(resOk.body.data.systemMessage.messageType, "system");
        assert.match(resOk.body.data.systemMessage.content, /Rose Sunset/);
    });

    it("reactToMessage adds, replaces, and toggles off user reactions", async () => {
        const msgId = "507f1f77bcf86cd799439021";
        const convId = "507f1f77bcf86cd799439011";
        const actorId = "507f1f77bcf86cd799439012";

        const origMsgFindById = MessageModel.findById;
        const origConvFindById = ConversationModel.findById;
        cleanups.push(() => {
            MessageModel.findById = origMsgFindById;
            ConversationModel.findById = origConvFindById;
        });

        const fakeMessage = {
            _id: msgId,
            conversationId: convId,
            reactions: [],
            async save() {
                return this;
            },
        };
        MessageModel.findById = () => ({ select: async () => fakeMessage });
        ConversationModel.findById = () => ({
            select: () => ({
                lean: async () => ({ _id: convId, participants: [actorId] }),
            }),
        });

        const controller = require("../services/chat/src/controllers/chat");

        // Add ❤️
        const res1 = makeRes();
        await callHandler(
            controller.reactToMessage,
            { user: { id: actorId }, params: { messageId: msgId }, body: { emoji: "❤️" } },
            res1
        );
        assert.equal(res1.statusCode, 200);
        assert.equal(fakeMessage.reactions.length, 1);
        assert.equal(fakeMessage.reactions[0].emoji, "❤️");

        // Replace ❤️ -> 🔥
        const res2 = makeRes();
        await callHandler(
            controller.reactToMessage,
            { user: { id: actorId }, params: { messageId: msgId }, body: { emoji: "🔥" } },
            res2
        );
        assert.equal(fakeMessage.reactions.length, 1);
        assert.equal(fakeMessage.reactions[0].emoji, "🔥");

        // Toggle 🔥 off
        const res3 = makeRes();
        await callHandler(
            controller.reactToMessage,
            { user: { id: actorId }, params: { messageId: msgId }, body: { emoji: "🔥" } },
            res3
        );
        assert.equal(fakeMessage.reactions.length, 0);
    });

    it("sendMessage stores replyToMessageId preview and voiceMeta cleanly", async () => {
        const convId = "507f1f77bcf86cd799439011";
        const actorId = "507f1f77bcf86cd799439012";
        const quotedMsgId = "507f1f77bcf86cd799439031";

        const origConvFindById = ConversationModel.findById;
        const origConvUpdate = ConversationModel.findByIdAndUpdate;
        const origRelExists = RelationshipModel.exists;
        const origMsgFindOne = MessageModel.findOne;
        const origMsgCreate = MessageModel.create;
        const origGetProfile = internalServices.getUserProfile;
        cleanups.push(() => {
            ConversationModel.findById = origConvFindById;
            ConversationModel.findByIdAndUpdate = origConvUpdate;
            RelationshipModel.exists = origRelExists;
            MessageModel.findOne = origMsgFindOne;
            MessageModel.create = origMsgCreate;
            internalServices.getUserProfile = origGetProfile;
        });

        ConversationModel.findById = () => ({
            select: () => ({
                lean: async () => ({ _id: convId, participants: [actorId, "507f1f77bcf86cd799439013"] }),
            }),
        });
        ConversationModel.findByIdAndUpdate = async () => ({});
        RelationshipModel.exists = async () => false;
        MessageModel.findOne = () => ({
            select: () => ({
                lean: async () => ({
                    _id: quotedMsgId,
                    content: "Meet at 5?",
                    messageType: "text",
                    sender: "507f1f77bcf86cd799439013",
                }),
            }),
        });
        let createdDoc = null;
        MessageModel.create = async (doc) => {
            createdDoc = { ...doc, _id: "507f1f77bcf86cd799439041" };
            return {
                ...createdDoc,
                toObject() {
                    return { ...createdDoc };
                },
            };
        };
        internalServices.getUserProfile = async () => ({ _id: actorId, username: "paras", name: "Paras" });

        const controller = require("../services/chat/src/controllers/chat");
        const res = makeRes();
        await callHandler(
            controller.sendMessage,
            {
                user: { id: actorId },
                body: {
                    conversationId: convId,
                    content: "Voice reply",
                    messageType: "voice",
                    replyToMessageId: quotedMsgId,
                    attachments: [{ url: "https://cdn.example/voice.webm", fileType: "audio" }],
                    voiceMeta: { durationSec: 7.4, waveform: [0.2, 0.8, 0.5] },
                },
            },
            res
        );

        assert.equal(res.statusCode, 201);
        assert.equal(createdDoc.messageType, "voice");
        assert.equal(createdDoc.replyToMessageId.toString(), quotedMsgId);
        assert.equal(createdDoc.replyPreview.content, "Meet at 5?");
        assert.equal(createdDoc.voiceMeta.durationSec, 7.4);
    });
});
