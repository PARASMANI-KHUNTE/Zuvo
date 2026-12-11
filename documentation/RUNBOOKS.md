# Zuvo Production Operational Runbooks

## 1. Dead-Letter Queue (DLQ) Recovery
**Symptoms**: `stream_dlq_total` alert fires or background notifications/indexing lag.
1. Open the Web Admin Console (`/admin` -> **DLQ Inspector**) or call `GET /admin/dlq` with an admin JWT.
2. Inspect the `error` field and `task.type` on failed entries.
3. Once the downstream dependency (e.g., MongoDB, SMTP, or `ai-ml`) is healthy, click **Replay** (`POST /admin/dlq/replay`) for recoverable entries, or **Purge All** (`DELETE /admin/dlq/purge`) if entries are stale/corrupted.

## 2. High 5xx Rate / Gateway Circuit Breaker Open
**Symptoms**: `HighErrorRate` Prometheus alert or `502 Bad Gateway` responses.
1. Check service health: `docker compose -f docker-compose.prod.yml ps`.
2. Inspect `/ready` on the failing microservice and check structured logs:
   ```bash
   docker compose -f docker-compose.prod.yml logs --tail=100 <service>
   ```
3. Check Jaeger (`:16686`) using the `X-Request-ID` / trace ID returned in error logs.

## 3. Moderation & User Safety Escalations
1. Navigate to `/admin` -> **Moderation & Reports** (or Mobile **Settings -> Admin Console**).
2. Review AI-flagged posts (`needs_review` / `flagged_hidden`) and user-submitted reports (`POST /interactions/report`).
3. Approve false positives or hide/suspend abusive accounts (`PATCH /auth/admin/users/:id/status`). All actions are recorded in `AuditLog` (`/admin/audit-logs`).

## 4. Feed Ranking & Emergency Tag Suppression
1. Navigate to `/admin` -> **Feed Controls** (or `PUT /api/v1/feed/admin/config`).
2. Add spam or abuse tags to `suppressedTags` or pin critical announcements in `pinnedPostIds`. Changes take effect immediately for `/api/v1/feed/for-you`.

## 5. MongoDB / Redis Outage
1. Verify Redis connectivity (`redis-cli ping`) and memory usage; clear stale cache keys if OOM occurs (`search:cache:*`).
2. Verify MongoDB replica set / Atlas network access and connection pool limits.
