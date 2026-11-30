const isParticipant = (conversation, userId) => {
    if (!conversation || !Array.isArray(conversation.participants) || !userId) return false;

    return conversation.participants.some(
        participant => participant && participant.toString() === userId.toString()
    );
};

const canJoinConversation = async (Conversation, conversationId, userId) => {
    if (!conversationId || !userId) return false;

    const conversation = await Conversation.findById(conversationId).select("participants").lean();
    return isParticipant(conversation, userId);
};

module.exports = { canJoinConversation, isParticipant };
