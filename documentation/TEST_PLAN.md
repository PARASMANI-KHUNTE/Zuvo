# Zuvo — Comprehensive Test Plan 🧪

| Field | Value |
|---|---|
| Version | 1.0 |
| Status | Active |
| Scope | Backend (10 services + gateway + shared kernel), Web (`Web/`), Mobile (`MobileApp/ZuvoMobile/`), infrastructure, and cross-cutting concerns |
| Related | [`API_REFERENCE.md`](API_REFERENCE.md), [`REALTIME_EVENTS.md`](REALTIME_EVENTS.md), [`BACKEND_WORKFLOW.md`](BACKEND_WORKFLOW.md), [`RUNBOOKS.md`](RUNBOOKS.md) |
| Issue | #109 |

---

## 1. Purpose & Scope

This plan defines **how Zuvo is verified end to end**: every service, every user-facing feature, both clients, and the non-functional properties the architecture claims (resilience, observability, security, performance, parity).

In scope:

- 10 business services: Auth, Blog, Interactions, Media, Realtime, Feed, Search, Chat, AI/ML, Worker — plus the API Gateway and `@zuvo/shared`.
- Web (Next.js 14) and Mobile (Expo / React Native) clients.
- Data planes: MongoDB, Redis (cache, counters, Streams, pub/sub), Qdrant.
- Infrastructure: Docker Compose, nginx, Prometheus, Jaeger, CI.

Out of scope (unless a change touches them): third-party providers (Cloudinary, SMTP, Google OAuth) — these are stubbed or contract-tested.

---

## 2. System Under Test

| Component | Base URL (local) | Health |
|---|---|---|
| API Gateway | `http://localhost:5000` | `/health`, `/ready` |
| Auth | `:8000` | `/health`, `/ready` |
| Blog | `:8001` | `/health`, `/ready` |
| Interactions | `:8002` | `/health`, `/ready` |
| Media | `:8003` | `/health`, `/ready` |
| Realtime (HTTP + WS) | `:8004` | `/health`, `/ready` |
| Feed | `:8005` | `/health`, `/ready` |
| Search | `:8006` | `/health`, `/ready` |
| Chat | `:8007` | `/health`, `/ready` |
| AI/ML (FastAPI) | `:8008` | `/health` |
| Worker | `:8010` | `/health`, `/metrics` |
| MongoDB / Redis / Qdrant | `:27017` / `:6379` / `:6333` | — |
| Jaeger / Prometheus | `:16686` / `:9090` | — |

**Public API surface** is the gateway only. Service ports are internal in production; direct-port tests are for local debugging only.

---

## 3. Test Strategy

### 3.1 Pyramid (target mix)

| Layer | Share | What it proves | Tooling |
|---|---|---|---|
| Unit | ~50% | Pure logic, validators, breakers, mappers | `node --test`, `pytest` |
| Contract | ~10% | Gateway ↔ service and client ↔ API schemas | OpenAPI schema assertions, Pact-style checks |
| Integration | ~30% | Real Mongo/Redis/Qdrant, streams, auth, cache | `node --test` + Supertest + ephemeral compose |
| E2E | ~10% | Critical user journeys on Web and Mobile | Playwright (web), Maestro (mobile) |
| Non-functional | Continuous | Security, resilience, performance, a11y | ZAP, k6, axe, Lighthouse, fault injection |

### 3.2 Risk tiers (drives priority and gating)

| Tier | Areas | Gate |
|---|---|---|
| **P0** | Auth/session, RBAC, post visibility, data loss, IDOR, secret leaks, payment-like irreversible actions | Blocks release |
| **P1** | Feed correctness, interactions/counters, chat delivery, search, media upload, moderation | Blocks release if >2 open |
| **P2** | Admin ops, analytics, AI quality, UI polish, non-critical settings | Tracked, may ship |

### 3.3 Definitions

- **Level**: `U` unit, `C` contract, `I` integration, `E2E` browser/device, `SEC`, `PERF`, `OBS`, `A11Y`.
- **Pri**: `P0`, `P1`, `P2`.
- **Pass criteria**: expected result exact; counters reconciled; no 5xx; no unhandled promise rejection; log/trace emitted with request ID.

---

## 4. Environments & Test Data

### 4.1 Environments

| Env | Purpose | Data | Notes |
|---|---|---|---|
| Local (`backend/docker-compose.yml`) | Dev + integration | Seeded fixtures | Fast reset via `docker compose down -v` |
| CI ephemeral | PR gates | Seeded fixtures | Spin up Mongo/Redis/Qdrant; run HTTP tests |
| Staging (`docker-compose.prod.yml`) | Release validation, E2E, load | Anonymized synthetic | Mirrors prod topology, 1 replica |
| Production | Synthetic monitors only | Real | Read-only smoke; no destructive tests |

### 4.2 Fixtures (create once, reuse)

| Fixture | Purpose |
|---|---|
| `user_a`, `user_b`, `user_private` | Social graph, follow requests, block/mute |
| `admin_user` | Admin endpoints, RBAC negatives |
| `post_public`, `post_draft`, `post_deleted`, `post_media` | Visibility, soft delete, media |
| `conversation_dm`, `conversation_group` | Chat membership and authorization |
| `report_pending`, `moderation_pending` | Safety and admin queues |
| `media_image`, `media_video`, `media_evil.exe` | Upload success/failure, MIME spoofing |
| `behavior_batch` | Telemetry ingestion and aggregation |
| `dlq_seed` | Replay/purge paths |

Seed via `npm run seed` in `backend/` and a `.env.test` with deterministic IDs. Tests must never depend on execution order.

### 4.3 Tooling (target state)

| Need | Tool | Current state |
|---|---|---|
| Unit/integration | `node --test`, `pytest` | ✅ present |
| HTTP integration | Supertest | ⚠️ add |
| Web E2E | Playwright | ❌ missing |
| Mobile E2E | Maestro | ❌ missing |
| API contract | OpenAPI schema validation (gateway already serves Swagger) | ⚠️ partial (`contractValidator.js`) |
| Load | k6 | ⚠️ scripts exist (`backend/load-tests`) but no gate |
| Security | OWASP ZAP baseline, `npm audit`, `pip-audit` | ❌ missing in CI |
| Accessibility | axe-core, Lighthouse | ❌ missing |
| Visual regression | Playwright screenshots | ❌ missing |
| Chaos | Existing `shared/infra/faultInjection.js` | ✅ present, not scheduled |

---

## 5. Functional Test Cases

### 5.1 Auth & Identity (`AUTH`)

| ID | Scenario | Expected | Level | Pri |
|---|---|---|---|---|
| AUTH-01 | Register with valid email/password | 201, user created unverified, verification email queued | I | P0 |
| AUTH-02 | Register duplicate email | 409, no second user | I | P0 |
| AUTH-03 | Register weak/short password, invalid email | 400 with field errors | U | P0 |
| AUTH-04 | Login before email verification | 403 with actionable message | I | P1 |
| AUTH-05 | Verify email with valid token | 200, `emailVerified=true` | I | P0 |
| AUTH-06 | Verify with expired/reused/garbage token | 400, no state change | I | P0 |
| AUTH-07 | Login valid credentials | 200 + access token + refresh cookie (`HttpOnly`, `SameSite`, `Secure` in prod) | I | P0 |
| AUTH-08 | Login wrong password / unknown email | 401, generic message (no enumeration), rate-limited | I | P0 |
| AUTH-09 | Refresh rotates token | New refresh issued; old refresh rejected (replay) | I | P0 |
| AUTH-10 | Concurrent refresh race | At most one succeeds; no session corruption | I | P1 |
| AUTH-11 | Logout | Refresh revoked, protected routes 401, socket disconnected | I | P0 |
| AUTH-12 | Forgot password for unknown email | 200 generic, no email sent | I | P1 |
| AUTH-13 | Reset with wrong/expired/reused OTP | 400; lockout after N attempts | I | P0 |
| AUTH-14 | Google OAuth happy path | Callback exchanges code, session established | E2E | P1 |
| AUTH-15 | OAuth with non-allowlisted `redirect_uri` | Rejected, no token leak | SEC | P0 |
| AUTH-16 | OAuth `state` mismatch/CSRF | Rejected | SEC | P0 |
| AUTH-17 | Expired/tampered access token | 401 | I | P0 |
| AUTH-18 | User calls admin endpoint | 403 | SEC | P0 |
| AUTH-19 | Profile update with XSS/markup payload | Stripped/escaped, stored safely | SEC | P1 |
| AUTH-20 | Change password | Old sessions invalidated | I | P0 |
| AUTH-21 | Delete profile | Cascades per policy; tokens dead; GDPR flow triggered | I | P1 |
| AUTH-22 | Username/email availability brute force | Rate-limited, no bulk enumeration | SEC | P1 |

### 5.2 Blog / Posts (`POST`)

| ID | Scenario | Expected | Level | Pri |
|---|---|---|---|---|
| POST-01 | Create published post | 201, appears in author feed after fan-out | I | P0 |
| POST-02 | Create draft | Not visible to others/feed/search | I | P1 |
| POST-03 | Edit own post | Persisted, audit entry, cache invalidated | I | P1 |
| POST-04 | Edit/delete someone else's post | 403 | SEC | P0 |
| POST-05 | Soft delete | 404/absent everywhere; DB row retained | I | P0 |
| POST-06 | Slug collision / unicode title | Unique slug, stable lookup by id and slug | U | P1 |
| POST-07 | Markdown XSS (`<script>`, `onerror`) | Sanitized on render and storage | SEC | P0 |
| POST-08 | Media array validation (image/video/audio/doc) | Accepted types only; previews resolve | I | P1 |
| POST-09 | Oversized payload / too many tags | 400, no partial write | U | P1 |
| POST-10 | Tag normalization (case, spaces, duplicates) | Deduped and searchable | U | P2 |
| POST-11 | Pagination (cursor/offset) | No duplicates/skips under concurrent inserts | I | P1 |
| POST-12 | Hidden/deleted post in list endpoints | Excluded everywhere | I | P0 |
| POST-13 | Author hydration (N+1) | Batched lookups, bounded query count | PERF | P1 |
| POST-14 | Moderation status filters | Non-approved excluded from public lists | SEC | P0 |
| POST-15 | Idempotent create (double submit) | Single post or safe duplicate policy | I | P2 |

### 5.3 Feed (`FEED`)

| ID | Scenario | Expected | Level | Pri |
|---|---|---|---|---|
| FEED-01 | Home feed for user with follows | Only followed authors, reverse chronological | I | P0 |
| FEED-02 | New post fan-out | Appears after worker completes; no permanent miss | I | P0 |
| FEED-03 | Cache invalidation on delete/hide | Removed on next read | I | P0 |
| FEED-04 | For You ranking | Ranked order returned; fallback when AI down | I | P1 |
| FEED-05 | Admin ranking config override | Applied, audited, reversible | I | P1 |
| FEED-06 | Pagination stability | No dup/skip across pages | I | P1 |
| FEED-07 | Empty feed (new user) | Empty state + suggestions | E2E | P2 |
| FEED-08 | Cache stampede | Single rebuild, bounded DB load | PERF | P2 |
| FEED-09 | Deleted/hidden author content | Excluded | I | P0 |

### 5.4 Interactions & Social Graph (`INT`)

| ID | Scenario | Expected | Level | Pri |
|---|---|---|---|---|
| INT-01 | Like toggle | Count +1/-1, idempotent, Redis and Mongo consistent | I | P0 |
| INT-02 | Like nonexistent/deleted post | 404, no counter drift | I | P0 |
| INT-03 | Comment create/reply nesting | Correct tree, counters update | I | P1 |
| INT-04 | Comment edit/delete permissions | Owner/admin only | SEC | P0 |
| INT-05 | Comment like sync | Counts consistent across clients | I | P1 |
| INT-06 | Follow public user | Immediate relationship, feed updates | I | P0 |
| INT-07 | Follow private user | Pending request, not in followers until accepted | I | P1 |
| INT-08 | Accept/reject follow request | Correct state, notifications | I | P1 |
| INT-09 | Follower/following lists | Paginated, no pending leakage | I | P1 |
| INT-10 | Unfollow | Removes relationship and feed content | I | P1 |
| INT-11 | Block user | Removes follow edges, hides content/chat, prevents new follows | I | P0 |
| INT-12 | Mute user | Content hidden from feed without notifying target | I | P1 |
| INT-13 | Report post/comment/user | Deduped, queued, invisible to target | I | P1 |
| INT-14 | Save/bookmark toggle | Idempotent, appears in `/saved` | I | P1 |
| INT-15 | Liked posts list | Matches actual likes, paginated | I | P2 |
| INT-16 | Counters under concurrency | No lost updates (atomic) | PERF | P0 |

### 5.5 Search (`SRCH`)

| ID | Scenario | Expected | Level | Pri |
|---|---|---|---|---|
| SRCH-01 | Search posts/users/tags | Relevant, typed results, paginated | I | P1 |
| SRCH-02 | Empty/whitespace query | Empty results or 400, no full scan | U | P1 |
| SRCH-03 | Regex/NoSQL injection payload | Escaped, no ReDoS, no operator injection | SEC | P0 |
| SRCH-04 | Tag and case normalization | Matches normalized tags | U | P2 |
| SRCH-05 | Semantic/hybrid results | Related titles surface; graceful fallback | I | P2 |
| SRCH-06 | Trending window | Only recent engagement counts | I | P2 |
| SRCH-07 | Suggested users | Excludes self/blocked; auth required | I | P1 |
| SRCH-08 | Cache versioning | Stale results invalidated on write | I | P1 |
| SRCH-09 | Search rate limit | 429 with retry-after | SEC | P1 |

### 5.6 Chat & Realtime (`CHAT`)

| ID | Scenario | Expected | Level | Pri |
|---|---|---|---|---|
| CHAT-01 | Create/get DM conversation | Single conversation per pair, members correct | I | P1 |
| CHAT-02 | List conversations | Sorted by last activity, unread counts correct | I | P1 |
| CHAT-03 | Message history pagination | Stable, no duplicates | I | P1 |
| CHAT-04 | Send message via HTTP and WS | Persisted once, broadcast to members only | I | P0 |
| CHAT-05 | Send to non-member (IDOR) | 403, no write, no broadcast | SEC | P0 |
| CHAT-06 | Create group + membership | Creator admin, members can read/write | I | P1 |
| CHAT-07 | Blocked user messaging | Blocked both directions | SEC | P0 |
| CHAT-08 | Typing indicators | Scoped to conversation, not leaked | I | P2 |
| CHAT-09 | Smart replies | Suggestions returned; fallback when AI down | I | P2 |
| CHAT-10 | Unread counters | Increment/decrement exactly once | I | P1 |
| CHAT-11 | Reconnect catch-up | Missed messages delivered, no duplicates | I | P1 |
| CHAT-12 | Message flood | Rate-limited, socket not dropped for normal users | PERF | P1 |
| CHAT-13 | Socket auth (expired/missing token) | Rejected before join | SEC | P0 |

### 5.7 Notifications (`NOTIF`)

| ID | Scenario | Expected | Level | Pri |
|---|---|---|---|---|
| NOTIF-01 | Like/comment/follow triggers notification | Persisted + realtime for recipient only | I | P1 |
| NOTIF-02 | Preferences filter | Disabled types not delivered/persisted | I | P2 |
| NOTIF-03 | Unread count | Matches unread rows | I | P2 |
| NOTIF-04 | Mark one / mark all read | Idempotent, count resets | I | P2 |
| NOTIF-05 | Pagination | Stable ordering | I | P2 |
| NOTIF-06 | Duplicate event delivery | Deduped or idempotent | I | P1 |
| NOTIF-07 | Entity deleted after notification | Renders safely (no 500) | I | P1 |
| NOTIF-08 | Offline then reconnect | Missed notifications available via API | E2E | P1 |

### 5.8 Media (`MEDIA`)

| ID | Scenario | Expected | Level | Pri |
|---|---|---|---|---|
| MEDIA-01 | Upload allowed image/video/audio/doc | 201, CDN URL, correct metadata | I | P1 |
| MEDIA-02 | Oversized file | 413/400, no partial object | I | P1 |
| MEDIA-03 | MIME spoof / executable | Rejected; no active content served | SEC | P0 |
| MEDIA-04 | AI alt-text | Generated, editable fallback | I | P2 |
| MEDIA-05 | Stream/download range requests | Correct `206`, seek works | I | P1 |
| MEDIA-06 | Delete someone else's media | 403 | SEC | P0 |
| MEDIA-07 | Transcode failure | Original retained, job retried/DLQ | I | P1 |
| MEDIA-08 | Orphan cleanup | Unreferenced assets removed per policy | DATA | P2 |

### 5.9 AI/ML (`AI`)

| ID | Scenario | Expected | Level | Pri |
|---|---|---|---|---|
| AI-01 | Embed + semantic search | Top-k relevant, deterministic shape | I | P2 |
| AI-02 | Related posts | Excludes self/deleted/blocked | I | P2 |
| AI-03 | Writing assist | Suggestion returned; no content mutation | I | P2 |
| AI-04 | TL;DR | Summary bounded, no crash on short post | I | P2 |
| AI-05 | Article Q&A (RAG) | Grounded answer + sources; refuses out-of-scope | I | P2 |
| AI-06 | Smart replies | Contextual, cached | I | P2 |
| AI-07 | Feed ranking endpoint | Valid ranked IDs; 0 scores on fallback | I | P1 |
| AI-08 | Text/media moderation | Labels returned; policy applied | I | P0 |
| AI-09 | Auth fraud scoring | High-risk blocked/challenged, low-risk allowed | I | P1 |
| AI-10 | Qdrant/AI down | Callers degrade (breaker/fallback), no 5xx cascade | RES | P0 |
| AI-11 | Prompt injection / data exfiltration | No system prompt or cross-user data leak | SEC | P1 |
| AI-12 | PII in prompts/logs | Redacted or excluded | SEC | P1 |

### 5.10 Safety & Moderation (`MOD`)

| ID | Scenario | Expected | Level | Pri |
|---|---|---|---|---|
| MOD-01 | Auto-flagged text/image | Hidden/filtered pending review | I | P0 |
| MOD-02 | Moderation queue access | Admin only | SEC | P0 |
| MOD-03 | Approve/reject | State changes propagate to feed/search | I | P1 |
| MOD-04 | Report triage (resolve/dismiss) | Status audited, reporter not exposed | I | P1 |
| MOD-05 | Rejected content never public | Excluded from all read paths | I | P0 |
| MOD-06 | Moderation bypass attempts (edit after approve) | Re-moderated | SEC | P1 |
| MOD-07 | Admin action audit trail | Actor, target, before/after captured | OBS | P1 |

### 5.11 Admin & Ops (`ADMIN`)

| ID | Scenario | Expected | Level | Pri |
|---|---|---|---|---|
| ADMIN-01 | List users / filter | Paginated, no secrets leaked | I | P2 |
| ADMIN-02 | Change user status/role | Applied, audited, cannot self-demote last admin | SEC | P0 |
| ADMIN-03 | DLQ list/replay/purge | Replay re-enqueues exactly once; purge confirmed | I | P1 |
| ADMIN-04 | Analytics endpoint | Aggregates match events | I | P2 |
| ADMIN-05 | Audit logs | Immutable, searchable, admin-only | SEC | P1 |
| ADMIN-06 | Feed config | Applied and reversible | I | P2 |
| ADMIN-07 | Non-admin access to any `/admin/*` | 403 | SEC | P0 |

### 5.12 Profiles & Settings (`PROF`)

| ID | Scenario | Expected | Level | Pri |
|---|---|---|---|---|
| PROF-01 | View profile by username | Correct data, counts, privacy respected | I | P1 |
| PROF-02 | Edit profile (name/bio/links) | Validated, sanitized | I | P1 |
| PROF-03 | Avatar/banner upload | Updated across clients | E2E | P1 |
| PROF-04 | Followers/following modals | Paginated, consistent | I | P1 |
| PROF-05 | Unknown user | 404 page, no crash | E2E | P2 |
| PROF-06 | Settings parity (web vs mobile) | Same fields and effects | E2E | P1 |
| PROF-07 | Session review/revoke | Revoked session cannot act | I | P0 |

### 5.13 Shorts (`SHORT`)

| ID | Scenario | Expected | Level | Pri |
|---|---|---|---|---|
| SHORT-01 | Vertical feed loads | Playable, paginated | E2E | P2 |
| SHORT-02 | Like/share from Shorts | Persists, count synced with post | I | P1 |
| SHORT-03 | Autoplay/pause on visibility | No audio bleed | E2E | P2 |
| SHORT-04 | Deleted/unavailable video | Skipped gracefully | I | P2 |

### 5.14 Behaviour Telemetry (`BEH`)

| ID | Scenario | Expected | Level | Pri |
|---|---|---|---|---|
| BEH-01 | Batch ingest (`/api/v1/events/batch`) | Auth required, schema validated | SEC | P1 |
| BEH-02 | Redis Stream write | Event persisted exactly once | I | P1 |
| BEH-03 | Worker aggregation | Counts match sent events | I | P2 |
| BEH-04 | PII/abuse | No sensitive fields accepted/stored | SEC | P1 |

---

## 6. Cross-Cutting Suites

### 6.1 Security (`SEC`)

| ID | Case | Expected |
|---|---|---|
| SEC-01 | AuthN on every non-public route | 401 without token |
| SEC-02 | AuthZ / IDOR sweep on all `/:id` routes | Cross-user access 403/404 |
| SEC-03 | Mass assignment (`role`, `isAdmin`, counters) | Ignored/rejected |
| SEC-04 | NoSQL operator injection (`$ne`, `$gt`) | Rejected, typed validation |
| SEC-05 | Regex injection / ReDoS | Escaped, bounded execution |
| SEC-06 | Stored/reflected XSS (posts, comments, bio, chat) | Sanitized |
| SEC-07 | CSRF on cookie-based refresh | SameSite + origin check |
| SEC-08 | SSRF via media/URL fetch | Allowlist, no internal metadata |
| SEC-09 | Path traversal in download/stream | Public ID validated |
| SEC-10 | Upload content sniffing | Magic-byte validation, safe headers |
| SEC-11 | Rate limits per IP/user/route | 429 + Retry-After, no bypass via headers |
| SEC-12 | Security headers (Helmet) | CSP/HSTS/frame/nosniff present |
| SEC-13 | CORS allowlist | Unknown origins rejected in prod |
| SEC-14 | Secrets in repo/logs/errors | None; scanning gate |
| SEC-15 | JWT `alg:none` / key confusion | Rejected |
| SEC-16 | Internal endpoints public | Blocked at gateway; service network-only |
| SEC-17 | `/metrics` unauthenticated | 401 without `METRICS_SECRET` in prod |
| SEC-18 | OAuth redirect allowlist | Enforced |
| SEC-19 | Dependency CVEs | `npm audit`/`pip-audit` clean (high/critical) |
| SEC-20 | Admin enumeration | No user existence leak to non-admins |

### 6.2 Resilience (`RES`)

| ID | Case | Expected |
|---|---|---|
| RES-01 | Breaker CLOSED under healthy calls | No latency penalty |
| RES-02 | Breaker opens at threshold | Fail-fast, fallback executes |
| RES-03 | HALF_OPEN probe success | Resets to CLOSED |
| RES-04 | HALF_OPEN probe failure | Reopens, cooldown respected |
| RES-05 | Downstream timeout (3 s) | Caller not blocked, fallback returned |
| RES-06 | Redis unavailable | Read paths degrade; no 5xx cascade |
| RES-07 | MongoDB unavailable | 503 with retry guidance; no data corruption |
| RES-08 | Qdrant/AI unavailable | Search falls back to text; ranking defaults |
| RES-09 | Worker crash mid-task | Message redelivered; DLQ after max retries |
| RES-10 | Poison message | Moved to DLQ, consumer continues |
| RES-11 | Duplicate event delivery | Idempotent handlers |
| RES-12 | Event ordering (follow then post) | Final state consistent |
| RES-13 | Graceful shutdown (SIGTERM) | In-flight requests finish, no dropped acks |
| RES-14 | Gateway route to dead service | Clean 502/503, no hang |

### 6.3 Performance (`PERF`)

| ID | Scenario | Target | Level |
|---|---|---|---|
| PERF-01 | `GET /feed` p95 | < 300 ms cached, < 800 ms cold | PERF |
| PERF-02 | `POST /blogs` p95 | < 400 ms | PERF |
| PERF-03 | Like/comment p95 | < 150 ms | PERF |
| PERF-04 | Search p95 | < 400 ms | PERF |
| PERF-05 | Chat send → receive p95 | < 200 ms | PERF |
| PERF-06 | Socket fan-out, 1k clients | No message loss, bounded memory | PERF |
| PERF-07 | Media upload throughput | Stable under 20 concurrent | PERF |
| PERF-08 | 30-min soak | No memory growth > 10%, no error spike | PERF |
| PERF-09 | DB index coverage on hot queries | `explain()` uses IXSCAN | DATA |
| PERF-10 | Cache hit ratio | > 80% on hot feed/search keys | PERF |

### 6.4 Observability (`OBS`)

| ID | Case | Expected |
|---|---|---|
| OBS-01 | `X-Request-ID` propagated on every hop | Same ID across logs/traces |
| OBS-02 | Jaeger trace for a feed request | Spans for gateway, service, Mongo/Redis |
| OBS-03 | `/metrics` on every service | Correct names/labels, auth enforced |
| OBS-04 | Alert rules | Fire on error rate/latency/queue depth |
| OBS-05 | DLQ depth metric | Visible and alertable |
| OBS-06 | Log correlation | Structured JSON with service/level/requestId |
| OBS-07 | No PII/secrets in logs | Verified by scan |
| OBS-08 | Dashboard | Golden signals per service |

### 6.5 Data Integrity (`DATA`)

| ID | Case | Expected |
|---|---|---|
| DATA-01 | Redis counters vs Mongo | Reconciled by repair job |
| DATA-02 | Soft delete respected in every query | No zombies in lists/search/feed |
| DATA-03 | Cache invalidation on writes | No stale reads after TTL |
| DATA-04 | Idempotency keys on writes | No duplicate posts/messages |
| DATA-05 | GDPR deletion cascade | Posts, media refs, messages, telemetry scrubbed |
| DATA-06 | Backup/restore drill | RPO/RTO documented and met |
| DATA-07 | Migrations/seed idempotent | Re-run safe |
| DATA-08 | Timezone/date handling | Consistent UTC storage/display |

### 6.6 Web ↔ Mobile Parity (`PAR`)

| ID | Area | Procedure | Pass |
|---|---|---|---|
| PAR-01 | Auth screens | Same fields, errors, OAuth, reset | Identical outcomes |
| PAR-02 | Compose/post | Same validation, media types, drafts | Same API payloads |
| PAR-03 | Feed interactions | Like/save/comment/follow | Same counters, optimistic rollback |
| PAR-04 | Search | Same results, filters, empty states | Same ordering |
| PAR-05 | Chat | Same membership rules, unread, typing | Same behavior |
| PAR-06 | Notifications | Same filters/read state | Same counts |
| PAR-07 | Shorts | Same video set, like/share | Same persistence |
| PAR-08 | Profile/settings | Same editable fields | Same effects |
| PAR-09 | Admin | Same ops + authorization | Same guardrails |
| PAR-10 | Design tokens | Colors, radii, typography | Visually aligned |
| PAR-11 | Error handling | Offline/5xx/expired session | Same recovery |
| PAR-12 | Deep links (mobile) vs URLs (web) | Post/user/shorts links | Resolve correctly |

> Maintain a machine-readable `docs/parity.json` (feature → web file → mobile file → status) and fail CI if a route exists on one client but not the other without an explicit `intentional-gap` marker.

### 6.7 UI/UX & Accessibility (`A11Y`)

| ID | Case | Expected |
|---|---|---|
| A11Y-01 | Color contrast (text/buttons) | ≥ 4.5:1 normal, ≥ 3:1 large |
| A11Y-02 | Keyboard-only navigation (web) | All actions reachable, visible focus |
| A11Y-03 | Screen reader labels | Icons/buttons/forms announced |
| A11Y-04 | Loading/empty/error states | Present on every page |
| A11Y-05 | Optimistic UI rollback | Failed action reverts + toast |
| A11Y-06 | Reduced motion | Animations respect preference |
| A11Y-07 | Touch targets (mobile) | ≥ 44×44 pt |
| A11Y-08 | Responsive breakpoints | 320/768/1024/1440 px usable |
| A11Y-09 | Dark-mode consistency | No white flashes (web + mobile) |
| A11Y-10 | Slow network (3G) | Skeletons, no blank screens |
| A11Y-11 | Orientation change (mobile) | Layout intact |
| A11Y-12 | Zoom 200% (web) | No clipping/overlap |

### 6.8 Compatibility (`COMP`)

| ID | Case |
|---|---|
| COMP-01 | Chrome, Firefox, Safari, Edge (latest 2) |
| COMP-02 | iOS 16+ and Android 12+ (mid-range device) |
| COMP-03 | Small/large screens and notches |
| COMP-04 | Expo Go + dev build |
| COMP-05 | Locale/timezone variations |
| COMP-06 | Feature flags on/off |

---

## 7. Automation & CI Gates

### 7.1 Current pipeline (`.github/workflows/ci.yml`)

| Job | What runs | Gap |
|---|---|---|
| `backend-test` | `node --test` (unit/mock-level) | No real Mongo/Redis/Qdrant, no HTTP-level tests |
| `web-build` | `next build` | No lint/test/E2E |
| `mobile-check` | `tsc --noEmit` | No lint/test/E2E |

### 7.2 Target gates

| Stage | Trigger | Must pass |
|---|---|---|
| PR fast (< 10 min) | Every PR | Lint, typecheck, unit, contract schema, backend integration (compose), `npm audit` high |
| PR e2e (< 20 min) | Every PR | Playwright smoke (auth, post, feed, like, chat), axe on key pages |
| Nightly | Schedule | Full E2E, mobile Maestro smoke, k6 load, ZAP baseline, chaos suite, visual diffs |
| Release | Tag | Full regression, perf thresholds, security sign-off, parity ledger check |

### 7.3 Coverage targets

- Backend unit: ≥ 80% lines on `shared/` and guards.
- Integration: 100% of gateway route groups exercised.
- E2E: 100% of P0 journeys; ≥ 80% of P1.
- No new P0/P1 defects open at release.

---

## 8. Execution Plan

| Phase | Duration | Focus | Exit criteria |
|---|---|---|---|
| **P0 — Harness** | 2–3 days | Ephemeral stack + seed fixtures, Supertest harness, request-ID assertions, Playwright project skeleton | `docker compose up` → tests green locally and in CI |
| **P1 — Critical paths** | Week 1 | AUTH, POST, INT, CHAT P0 cases; RBAC/IDOR sweep; web smoke E2E | All P0 functional cases automated |
| **P2 — Security baseline** | Week 1–2 | SEC-01..20, ZAP baseline, dependency audit, upload abuse | No high/critical findings |
| **P3 — Resilience & data** | Week 2 | RES-01..14, DATA-01..08, chaos schedule, counter reconciliation | Breaker/DLQ proofs automated nightly |
| **P4 — Performance** | Week 3 | PERF-01..10 with k6, thresholds in CI, index review | Budgets met on staging |
| **P5 — Parity & UX** | Week 3 | PAR-01..12, A11Y-01..12, Maestro smoke, visual diffs | Parity ledger green, no a11y blockers |
| **P6 — Continuous** | Ongoing | Regression, nightly suites, flake budget < 2% | Stable trendline |

Suggested sequencing within a release: **smoke → P0 functional → security → resilience → performance → parity/UX → full regression**.

---

## 9. Defect Management

| Severity | Definition | SLA |
|---|---|---|
| S1 / Blocker | Auth bypass, data loss, secret exposure, complete outage | Fix before merge/release |
| S2 / Critical | Major feature broken, wrong authorization, counter corruption | 24 h |
| S3 / Major | Feature degraded with workaround | Next release |
| S4 / Minor | Cosmetic, copy, non-blocking UX | Backlog |

Every defect links: test case ID, request ID, trace, reproduction, expected vs actual, environment, and client (web/mobile/both).

---

## 10. Recommended Approach

**1. Risk-based, not exhaustive-first.** Automate the P0 blast-radius paths (auth, RBAC/IDOR, post visibility, chat membership, counters) before breadth. These are where a bug is unrecoverable.

**2. Test the real thing where it matters.** Current tests are mostly mock-level. Add an ephemeral compose stack (Mongo/Redis/Qdrant) and Supertest so integration tests exercise real middleware, real Streams, and real cache invalidation. Keep mocks only for pure unit logic.

**3. Contract-first to stop web/mobile drift.** The gateway already serves OpenAPI. Generate a schema test per route and validate both clients' payloads against it. This is the cheapest long-term defense against the parity problem you asked about.

**4. Treat parity as a build artifact.** A `parity.json` ledger + a CI check that every user-facing route/action exists on both clients (or is explicitly marked intentional) turns "are we on the same page?" into a pass/fail signal instead of a manual audit.

**5. Automate resilience proofs.** Reuse `faultInjection.js` to force breaker OPEN/HALF_OPEN, kill Redis, slow AI, and poison the DLQ on a schedule. Resilience claims should be tests, not documentation.

**6. Budget performance in CI.** k6 smoke on PR with p95 thresholds; nightly load/soak. A regression that doubles feed latency should fail the build, not surface in production.

**7. Security as a gate, not an audit.** ZAP baseline + dependency scanning on every PR; quarterly deeper review. Prioritize IDOR and authz because the service surface is large.

**8. Make observability assertable.** Integration tests should assert `X-Request-ID` propagation, span creation, and metric emission. This catches silent wiring breaks (like the `:8009` doc/port drift) early.

**9. Keep fixtures deterministic and isolated.** One seed, unique IDs per test, no order dependence, automatic teardown. Flaky suites erode trust faster than missing tests.

**10. Roll out in phases (Section 8).** Start with harness + P0 in week 1, then security, resilience, performance, and parity. Gate releases on P0/P1, trend everything else.

### Immediate next actions (ordered)

1. Add `backend/tests/integration/` with Supertest + compose-backed fixtures (AUTH-01..11, POST-01..05, INT-01/06/11, CHAT-04/05).
2. Add Playwright smoke for web: register → login → create post → like → follow → search → chat.
3. Add Maestro flow for mobile: login → feed → compose → like → profile → chat.
4. Add `npm audit`/`pip-audit` and ZAP baseline jobs.
5. Add k6 thresholds for feed/post/like/search.
6. Publish `docs/parity.json` and the CI parity check.
7. Schedule nightly chaos + soak runs.

---

## Appendix A — Commands

```bash
# Backend unit tests
cd backend && npm ci && npm test

# Full local stack
docker compose -f backend/docker-compose.yml up -d
docker compose -f backend/docker-compose.yml ps

# Health checks
curl http://localhost:5000/health
curl http://localhost:8000/health

# Web
cd Web && npm ci && npm run lint && npm run build && npm run dev

# Mobile
cd MobileApp/ZuvoMobile && npm ci && npx tsc --noEmit && npx expo start
```

## Appendix B — Known verification gaps (current state)

| Gap | Impact | Recommendation |
|---|---|---|
| Tests are mock-level, no HTTP/service integration | Wiring/auth/cache bugs can pass CI | Add compose-backed Supertest suite |
| No web E2E | Critical journeys unverified | Playwright P0 smoke |
| No mobile E2E | Parity claims unverified | Maestro smoke |
| CI runs no lint/tests for Web beyond build | Regressions slip | Add `next lint` + Playwright |
| Mobile CI only typechecks | Runtime/native issues unseen | Add Maestro + Expo doctor |
| No coverage threshold | Untested code accumulates | Enforce 80% on shared/guards |
| No dependency/security scan | Supply-chain risk | `npm audit` + `pip-audit` + ZAP |
| No perf gate | Latency regressions unnoticed | k6 thresholds |
| No contract tests | Web/mobile drift | OpenAPI schema tests + parity ledger |
| No a11y automation | Accessibility regressions | axe + Lighthouse in CI |
| Doc/port drift (AI/ML `:8009` vs `:8008`) | Operational confusion | Fixed in README/Backend Workflow with this plan |


---

## Appendix C — Super-App Phase 1–5 Verification & Security Gates

Every feature phase (`#129`–`#147`) and audit bug fix (`#124`–`#128`) must satisfy the following checks before merging to `main`:

| Phase | Domain Verification Requirements | Automated & Parity Gates |
|---|---|---|
| **Phase 1 (`#124`, `#126`, `#129`–`#133`)** | • `workspaceConfig` & `savedPresets` Joi validation + Redis `user:workspace:{id}` cache invalidation tests<br>• Contrast helper guarantees WCAG AA readability on custom accent colors<br>• Disabled modules (`Shorts`, `Marketplace`) trigger **zero** API calls and hide nav routes cleanly across Web & Mobile<br>• Per-chat theme updates and emoji reactions broadcast over Socket.io and persist | `backend npm test`, Web `eslint --max-warnings=0` + `next build`, Mobile `tsc --noEmit` + `expo lint` |
| **Phase 2 (`#125`, `#134`–`#137`)** | • `Post` requires `title` only for `article`; `micro`, `thread`, `poll`, `repost` persist cleanly<br>• Concurrent poll vote tests prevent duplicate votes (`PollVote` unique index)<br>• Story 24h TTL index + `close_friends` / `Relationship` block exclusion enforced<br>• `viewOnce` media rejects replay once consumed | `backend npm test`, Web/Mobile build & lint clean |
| **Phase 3 (`#128`, `#138`–`#141`)** | • Security IDOR suite asserts revoked org members, banned community users, and insufficient roles fail closed (`403 Forbidden`)<br>• Immutable `AuditLog` emitted for role grants/revocations and rule-cited post removals<br>• Easy-Apply forwards IC profile cleanly to `RECRUITER` members | Security integration suite (`node --test`), AI/ML custom toxicity threshold `pytest` |
| **Phase 4 (`#127`, `#142`–`#144`)** | • Blocked users rejected (`403`) from initiating calls or minting LiveKit tokens<br>• Spectator tokens strictly scoped (`canPublish: false`); HLS egress webhook signature verified in constant time<br>• Gateway CSP headers include configured LiveKit/CDN origins without `*` wildcards<br>• Mobile `npx expo prebuild --clean` compiles native WebRTC plugins | `backend npm test`, Web/Mobile lint + builds, Docker Compose LiveKit + Egress smoke |
| **Phase 5 (`#145`–`#147`)** | • Geospatial `2dsphere` tests accurately filter listings by coordinates + radius<br>• Qdrant `listings` index & scam classifier pass `pytest`; `LISTING_INDEX` failures land safely in `zuvo_dlq`<br>• Buyers cannot self-accept offers or mutate listing `availability` (`403`) | `backend npm test`, `ai-ml pytest`, cross-client Marketplace & In-Chat Offer E2E verification |
