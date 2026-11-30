/** Only accepted relationships count as followers/following. */
const acceptedRelationshipFilter = (party, userId) => ({
    [party]: userId,
    status: "following"
});

module.exports = { acceptedRelationshipFilter };
