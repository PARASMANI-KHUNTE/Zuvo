import api from './api';

export async function trackBehaviourEvent(
  type: 'view' | 'dwell' | 'like' | 'save' | 'share' | 'comment' | 'hide',
  postId: string,
  tags: string[] = [],
  dwellMs: number = 0
) {
  try {
    await api.post('/api/v1/events/batch', {
      events: [
        {
          type,
          postId,
          tags,
          dwellMs,
          timestamp: new Date().toISOString(),
        },
      ],
    });
  } catch {
    // non-blocking telemetry
  }
}
