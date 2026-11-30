const { describe, it } = require("node:test");
const assert = require("node:assert");
const { canJoinConversation, isParticipant } = require("../services/realtime/src/chatMembership");

describe("WebSocket Chat Membership", () => {
    const participantId = "507f1f77bcf86cd799439011";
    const otherId = "507f1f77bcf86cd799439012";
    const Conversation = {
        findById: async (id) => {
            if (id !== "conversation-1") return null;
            return {
                participants: [{ toString: () => participantId }, { toString: () => otherId }]
            };
        }
    };
    const leanConversationModel = {
        findById: (id) => ({ select: () => ({ lean: () => Conversation.findById(id) }) })
    };

    it("recognizes a participant by string or ObjectId-like value", () => {
        assert.strictEqual(isParticipant({ participants: [participantId] }, participantId), true);
        assert.strictEqual(isParticipant({ participants: [{ toString: () => participantId }] }, participantId), true);
    });

    it("rejects non-participants and malformed conversations", () => {
        assert.strictEqual(isParticipant({ participants: [otherId] }, participantId), false);
        assert.strictEqual(isParticipant(null, participantId), false);
        assert.strictEqual(isParticipant({}, participantId), false);
    });

    it("allows a participant to join their conversation", async () => {
        assert.strictEqual(await canJoinConversation(leanConversationModel, "conversation-1", participantId), true);
    });

    it("denies a non-participant", async () => {
        assert.strictEqual(await canJoinConversation(leanConversationModel, "conversation-1", "someone-else"), false);
    });

    it("denies unknown conversations and missing ids", async () => {
        assert.strictEqual(await canJoinConversation(leanConversationModel, "missing", participantId), false);
        assert.strictEqual(await canJoinConversation(leanConversationModel, null, participantId), false);
        assert.strictEqual(await canJoinConversation(leanConversationModel, "conversation-1", null), false);
    });
});
