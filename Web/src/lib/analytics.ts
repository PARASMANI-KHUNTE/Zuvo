import apiClient from "./api";

export interface BehaviourEvent {
    type: "post_impression" | "post_read_heartbeat" | "search_query" | "search_click";
    postId?: string;
    tags?: string[];
    dwellMs?: number;
    scrollPct?: number;
    ts?: number;
}

const queue: BehaviourEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

export function flushBehaviourEvents() {
    if (queue.length === 0) return;
    const batch = queue.splice(0, 50);
    apiClient.post("/events/batch", { events: batch }).catch(() => {
        // Best-effort telemetry; never block user flows
    });
}

export function trackBehaviourEvent(event: BehaviourEvent) {
    queue.push({ ...event, ts: event.ts || Date.now() });
    if (queue.length >= 10) {
        if (flushTimer) clearTimeout(flushTimer);
        flushTimer = null;
        flushBehaviourEvents();
    } else if (!flushTimer) {
        flushTimer = setTimeout(() => {
            flushTimer = null;
            flushBehaviourEvents();
        }, 5000);
    }
}
