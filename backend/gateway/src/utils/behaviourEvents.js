const ALLOWED_EVENT_TYPES = new Set([
    "post_impression",
    "post_read_heartbeat",
    "search_query",
    "search_click"
]);

function normalizeBehaviourBatch(rawEvents, userId = null) {
    if (!Array.isArray(rawEvents)) return [];
    return rawEvents
        .slice(0, 50)
        .filter(ev => ev && typeof ev === "object" && ALLOWED_EVENT_TYPES.has(ev.type))
        .map(ev => ({
            type: ev.type,
            userId: userId ? String(userId) : null,
            postId: ev.postId ? String(ev.postId) : null,
            tags: Array.isArray(ev.tags) ? ev.tags.slice(0, 10).map(t => String(t).toLowerCase()) : [],
            dwellMs: Math.max(0, Math.min(Number(ev.dwellMs) || 0, 3600000)),
            scrollPct: Math.max(0, Math.min(Number(ev.scrollPct) || 0, 100)),
            ts: ev.ts || Date.now()
        }));
}

module.exports = { normalizeBehaviourBatch, ALLOWED_EVENT_TYPES };
