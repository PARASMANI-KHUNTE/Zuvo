import apiClient from "@/lib/api";

export type BehaviourEventType =
    | "post_impression"
    | "post_read_heartbeat"
    | "search_query"
    | "search_click";

export async function trackBehaviourEvent(
    type: BehaviourEventType,
    postId: string,
    tags: string[] = [],
    dwellMs: number = 0
) {
    try {
        await apiClient.post("/events/batch", {
            events: [
                {
                    type,
                    postId,
                    tags,
                    dwellMs,
                    ts: Date.now(),
                },
            ],
        });
    } catch {
        // non-blocking telemetry
    }
}
