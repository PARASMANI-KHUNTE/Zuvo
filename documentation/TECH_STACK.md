# Zuvo Technology Stack — What, Why, How 🔧

| Field | Value |
|---|---|
| Version | 1.0 |
| Source of truth | Manifests, `docker-compose*.yml`, `nginx/nginx.conf`, `.github/workflows/ci.yml`, and service source on `main` |
| Related | [`TEST_PLAN.md`](TEST_PLAN.md), [`BACKEND_WORKFLOW.md`](BACKEND_WORKFLOW.md), [`DEPLOYMENT_GUIDE.md`](DEPLOYMENT_GUIDE.md), [`RUNBOOKS.md`](RUNBOOKS.md) |
| Issue | #114 |

This document explains **every major technology in Zuvo**: what it is, the version we run, why it was chosen, where/how it is wired, and what to watch out for. It is intentionally more detailed than the README overview.

---

## 1. Selection Principles

Zuvo's stack follows five rules:

1. **One language on the hot path.** JavaScript/TypeScript for the gateway, all Node services, and both clients — one mental model, one set of tooling.
2. **Managed services over infrastructure we must operate.** Cloudinary for media, Gemini/OpenAI for generation. No GPU fleet.
3. **Failure is expected.** Circuit breakers, DLQs, fallbacks, and readiness probes are part of the stack, not add-ons.
4. **Async by default for fan-out.** Anything that can be slow or fan out to N users goes through Redis Streams.
5. **Observability is a dependency.** Tracing, metrics, and structured logs ship with every service through `@zuvo/shared`.

---

## 2. Stack at a Glance

| Layer | Technologies |
|---|---|
| Web | Next.js 14.2 (App Router), React 18, TypeScript 5, Tailwind 3.4, Framer Motion 11, lucide-react, axios, socket.io-client, browser-image-compression, date-fns |
| Mobile | Expo SDK 54, React Native 0.81.5, React 19.1, expo-router 6, React Navigation 7, Reanimated 4, expo-secure-store, expo-image/video/picker, expo-blur, expo-haptics, expo-auth-session, axios, socket.io-client |
| Gateway | Node 20, Express 5.2, http-proxy-middleware 3, Helmet 8, CORS, compression, morgan, swagger-jsdoc + swagger-ui-express, openapi-request-validator |
| Services | Node 20, Express 5.2, Mongoose 9, Redis 5.x client, Joi 18, bcrypt 6, jsonwebtoken 9, Passport 0.7 (Google OAuth), Winston 3, Opossum 9, nodemailer 8 |
| Data | MongoDB 7.0, Redis 7.2, Qdrant (vector DB) |
| Async | Redis Streams (`zuvo_tasks`, `zuvo_tasks:dlq`), Redis pub/sub, Socket.io + Redis adapter |
| AI/ML | Python 3.11, FastAPI ≥0.115, Uvicorn, Pydantic v2, httpx, qdrant-client, prometheus-client, pytest; Gemini 2.0 Flash / GPT-4o-mini |
| Observability | OpenTelemetry SDK 0.53 + auto-instrumentations, Jaeger, prom-client, Prometheus, Winston JSON logs |
| Infra | Docker, Docker Compose, Nginx 1.25, GitHub Actions (Node 20, Python 3.11), CodeRabbit, GitGuardian |
| Security | Helmet, CORS allowlist, JWT rotation, bcrypt, Mongo sanitize, XSS stripping, Joi, contract validation, internal token, metrics secret |
| Testing | `node --test` (28 files, ~90 cases), pytest, k6, custom fault injection |

---

## 3. Runtime Topology

```text
Browser ──► Nginx :80 ──► Next.js :3000
                     └──► Gateway :5000 ──► Auth :8000
                                        ├──► Blog :8001
                                        ├──► Interactions :8002
                                        ├──► Media :8003
                                        ├──► Realtime :8004 ◄── Socket.io
                                        ├──► Feed :8005
                                        ├──► Search :8006
                                        ├──► Chat :8007
                                        ├──► Worker :8010 (/admin, /metrics)
                                        └──► AI/ML :8008 ──► Qdrant :6333
MongoDB :27017   Redis :6379   Jaeger :16686   Prometheus :9090
```

Key wiring rules:

- **Only Nginx/the gateway is public.** Nginx blocks `/api/v1/*/internal/*` outright; the gateway independently rejects internal prefixes and places `/admin` behind `authenticate + authorize("admin")`.
- **Services are stateless.** Sessions live in JWTs + Redis/Mongo; any instance can serve any request.
- **The gateway keeps connections alive** (`http.Agent` with `maxSockets: 50`, `keepAliveMsecs: 30s`) and uses a **60s proxy timeout**.

---

## 4. Web Stack (`Web/`)

### 4.1 Next.js 14.2 (App Router)

- **What:** React framework with server components, file-based routing, SSR/SSG, and route-level code splitting.
- **Why:** Posts and profiles need crawlable, fast first paint (SEO), while the authenticated app benefits from per-route bundles. The App Router matches the mental model used by `expo-router` on mobile.
- **How:**
  - Routes in `src/app/**/page.tsx` (feed, post, profile, search, explore, saved, shorts, messages, notifications, settings, admin, auth flows).
  - Global providers in `app/layout.tsx`: `AuthContext`, `SocketContext`, `ToastContext`, `ModalContext`, `ConfirmationContext`.
  - `error.tsx` / `global-error.tsx` provide error boundaries per route and globally.
- **Operational notes:** `next build` is the CI gate; no `next export` — the app is served by a Node runtime in Docker. Env is baked at build time for `NEXT_PUBLIC_*`.

### 4.2 React 18 + TypeScript 5

- **What:** UI runtime + static typing.
- **Why:** Concurrent rendering keeps feeds responsive during navigation; TypeScript catches API-shape drift between contexts/hooks and components.
- **How:** All UI in `.tsx`; shared types in `src/lib` and inline props; `tsconfig.json` with strict defaults from Next.

### 4.3 Tailwind CSS 3.4 + PostCSS + Autoprefixer

- **What:** Utility-first CSS pipeline.
- **Why:** Fast, consistent implementation of the shared design tokens without a runtime CSS-in-JS cost.
- **How:**
  - `tailwind.config.ts` defines `background`, `surface.{DEFAULT,subtle,elevated}`, `primary`, `secondary`, `accent`, `border`, plus `shadow-{subtle,card,elevation}`.
  - `globals.css` defines CSS variables and reusable component classes: `.glass-panel`, `.btn-primary`, `.btn-secondary`, `.form-input`, `.tag-chip`.
- **Operational notes:** Tokens are duplicated (by design) in `MobileApp/ZuvoMobile/constants/theme.ts`; changing one without the other breaks parity.

### 4.4 Framer Motion 11

- **What:** Declarative animation library.
- **Why:** Micro-interactions (panel fades, hover lifts, modal transitions) with spring physics and layout animations.
- **How:** Used across 16+ components; no global animation wrapper — each component opts in.

### 4.5 lucide-react

- **What:** SVG icon set as React components.
- **Why:** Tree-shakeable, consistent stroke style, no icon font.
- **How:** Imported per icon in nav, post actions, settings, admin.

### 4.6 Axios 1.13 (`lib/api.ts`)

- **What:** Promise-based HTTP client.
- **Why:** Interceptors make silent token refresh and normalized error handling trivial.
- **How:**
  - `baseURL = NEXT_PUBLIC_API_URL || http://localhost:5000/api/v1`, `withCredentials: true`.
  - Request interceptor adds `X-Request-ID` (`crypto.randomUUID()`).
  - Response interceptor performs **single-flight silent refresh** on 401 (`refreshPromise`), retries the original request once, skips auth paths.
  - Dispatches `zuvo:token-refreshed` / `zuvo:session-expired` window events so `AuthContext` and the socket reconnect.
- **Operational notes:** The refresh token never touches JS storage on web — it stays in the HttpOnly cookie.

### 4.7 socket.io-client 4.8

- **What:** Realtime client with reconnection and rooms.
- **Why:** Handles transport fallback (WebSocket → polling), heartbeats, and auth payloads without custom reconnect logic.
- **How:** `context/SocketContext.tsx` connects to `NEXT_PUBLIC_REALTIME_URL || http://localhost:5000` with `auth: { token }`; on auth errors it triggers a throttled (10s) refresh. `hooks/useChat.ts` consumes message/typing events.

### 4.8 browser-image-compression

- **What:** Client-side image compressor.
- **Why:** Cuts upload size/time on slow networks and reduces Cloudinary transformation load.
- **How:** Invoked in `lib/mediaUpload.ts` before the multipart upload.

### 4.9 date-fns

- **What:** Modular date utility library.
- **Why:** Small, tree-shakeable, immutable; avoids pulling Moment.
- **How:** Relative timestamps ("3h ago") across posts, comments, notifications.

### 4.10 ESLint 8 + eslint-config-next

- **What:** Linting with Next-aware rules.
- **Why:** Catches hook misuse, missing keys, and Next-specific pitfalls.
- **How:** `npm run lint`; **not currently wired into CI** (a documented gap).

---

## 5. Mobile Stack (`MobileApp/ZuvoMobile/`)

### 5.1 Expo SDK 54 + React Native 0.81.5 + React 19.1

- **What:** Managed React Native toolchain.
- **Why:** One codebase for iOS/Android, OTA updates, and no native project maintenance for a small team.
- **How:** `expo start`, `expo start --android/--ios`, dev builds for native modules. `app.json` holds scheme, splash, icons.
- **Operational notes:** SDK 54 pins React 19/RN 0.81; upgrades must move all three together.

### 5.2 expo-router 6

- **What:** File-based routing for React Native.
- **Why:** Mirrors Next.js App Router, so web/mobile screen structure stays aligned.
- **How:** `app/(tabs)/` for tab screens (home, explore, search, shorts, compose trigger), `app/post/[id].tsx`, `app/profile/[username].tsx`, `app/edit/[id].tsx`, auth group, `app/admin.tsx`.

### 5.3 React Navigation 7 (native, bottom-tabs, elements)

- **What:** Navigation primitives used by expo-router under the hood.
- **Why:** Native tab bar behavior, gesture stacks, and header customization.
- **How:** Tab layout in `app/(tabs)/_layout.tsx`; `components/haptic-tab.tsx` for tactile tab feedback.

### 5.4 expo-secure-store + AsyncStorage

- **What:** Encrypted key-value storage (`SecureStore`) and plain KV (`AsyncStorage`).
- **Why:** Mobile clients cannot use HttpOnly cookies, so refresh/access tokens must live in the OS keychain/keystore.
- **How:**
  - `utils/tokenStorage.ts` wraps `SecureStore` with `ACCESS_TOKEN_KEY` / `REFRESH_TOKEN_KEY`.
  - Auth service returns the refresh token **in the response body** for native clients (`isMobileClient(req)`), which the app stores securely.
  - `AsyncStorage` is reserved for non-sensitive state.
- **Operational notes:** This is why the auth cookie logic branches: web = cookie only, mobile = body token.

### 5.5 expo-blur, Reanimated 4, Gesture Handler, Haptics

- **What:** Native visual/motion primitives.
- **Why:** Deliver the same "glass + motion" language as web without CSS.
- **How:** Blur on tab/modals; Reanimated on transitions and list animations; Gesture Handler for swipe/press; Haptics on key actions.

### 5.6 expo-image, expo-video, expo-image-picker

- **What:** Native media components.
- **Why:** Memory-efficient image caching, native video playback, camera/gallery access.
- **How:** `expo-image` for avatars/post media; `expo-video` in Shorts; `expo-image-picker` in `app/compose.tsx`.

### 5.7 expo-auth-session, expo-web-browser, expo-linking

- **What:** OAuth + deep-link plumbing.
- **Why:** Google OAuth requires a browser round-trip and a redirect back into the app.
- **How:** Auth screens build the authorize URL and handle the callback deep link; the backend callback remains the source of truth.

### 5.8 expo-symbols / @expo/vector-icons, expo-font, expo-splash-screen, expo-system-ui, expo-constants, expo-status-bar

- **What:** Platform icons, fonts, splash, system theming, runtime constants, status bar.
- **Why:** Native look and correct safe-area/status-bar behavior.
- **How:** `components/ui/icon-symbol.*` maps SF Symbols ↔ Material Icons per platform.

### 5.9 jwt-decode

- **What:** Client-side JWT payload decoder (no signature verification).
- **Why:** Instant user hydration and expiry checks before a network call.
- **How:** `context/AuthContext.tsx` decodes the access token into `normalizeUser(...)`.

### 5.10 Axios + socket.io-client (mobile)

- **What:** Same HTTP/realtime clients as web.
- **Why:** Shared mental model and API contract.
- **How:** `utils/api.ts` uses `GATEWAY_URL` (`EXPO_PUBLIC_API_URL`, Android emulator `10.0.2.2`, otherwise `localhost`), injects `Authorization`, adds `X-Mobile-Client` (so auth returns a body refresh token), and runs single-flight refresh from SecureStore. `context/SocketContext.tsx` mirrors web.
- **Operational notes:** Android emulator networking is the usual "works on iOS, not Android" cause; the config handles it explicitly.

> `lottie-react-native` is declared but not referenced in app source — see tech debt.

---

## 6. Backend Core

### 6.1 Node.js 20 LTS

- **What:** JavaScript runtime.
- **Why:** LTS support window, native `--test` runner, stable ESM/CJS interop (services use CommonJS).
- **How:** All services + gateway + shared library; CI uses Node 20 with npm cache.

### 6.2 Express 5.2

- **What:** HTTP framework.
- **Why:** Mature middleware ecosystem; v5 propagates async errors to the error handler, removing most `try/catch(next)` boilerplate.
- **How:** Each service creates an `app`, mounts middleware in a consistent order, defines routes (many with `@openapi` JSDoc), and ends with `errorHandler`.
- **Operational notes:** Error-handling signatures differ subtly from v4; verify middleware compatibility when adding new packages.

### 6.3 http-proxy-middleware 3 (Gateway)

- **What:** Reverse proxy middleware.
- **Why:** One public ingress, path-prefix routing, WebSocket upgrade, and uniform headers/timeouts.
- **How:**
  - Prefix map: `/api/v1/auth|blogs|media|interactions|feed|search|chat|notifications|ai`, plus `/admin` and `/socket.io`.
  - Adds `X-Request-ID` on proxied requests; 60s `proxyTimeout`/`timeout`; friendly 502/503 JSON for API clients and a redirect to `/auth/login?error=service_unavailable` for browser navigations.
  - WS proxy uses `pathFilter` so both `/socket.io` polling and upgrades work.
  - `/api/v1/events/batch` behaviour ingestion is handled at the gateway (non-blocking → Redis Streams).

### 6.4 Helmet 8 + CORS + compression + morgan

- **What:** Security headers, cross-origin policy, gzip, HTTP logging.
- **Why:** Baseline hardening + smaller payloads + dev visibility.
- **How:** Gateway sets CSP (default directives + explicit `connect-src`/`img-src` allowances for Cloudinary/sockets), CORS from `CORS_ORIGIN`, `compression()`, and `morgan("dev")` only outside production. Services use Helmet/CORS individually too.
- **Operational notes:** There is **no `express-rate-limit` in the gateway**; edge rate limiting is Nginx's job. Service-level limits use the shared Redis limiter.

### 6.5 Body limits and payload safety

- **What:** `express.json({ limit: "64kb" })` at the gateway.
- **Why:** Prevents large JSON abuse while leaving media to multipart uploads (Nginx allows 50 MB; media service caps at 100 MB).
- **How:** Global gateway JSON parser; media uses Multer.

### 6.6 dotenv, cookie-parser, slugify, nodemon, concurrently

- **dotenv:** loads `.env` per service; all config is 12-factor env.
- **cookie-parser:** reads the HttpOnly `refreshToken` cookie.
- **slugify:** human-readable post slugs (blog).
- **nodemon:** dev auto-reload.
- **concurrently:** `npm run dev` launches all services + gateway.

---

## 7. Data, Caching & Messaging

### 7.1 MongoDB 7.0 + Mongoose 9.2

- **What:** Document database + ODM.
- **Why:** Posts have heterogeneous bodies (text, media arrays, tags, moderation metadata) and comments are naturally nested; schema flexibility beats rigid joins here. Mongoose adds validation, indexes, hooks, and a single model registry.
- **How:**
  - Models live in `backend/shared/domain/models/` (`User`, `Post`, `Comment`, `Like`, `Relationship`, `SavedPost`, `Conversation`, `Message`, `Notification`, `Report`, `HiddenPost`).
  - Connection (`shared/infra/database.js`): `maxPoolSize 10`, `minPoolSize 2`, `serverSelectionTimeoutMS 5s`, `connectTimeoutMS 10s`, retryable reads/writes, 10s heartbeat.
  - Startup fails fast (`process.exit(1)`) on connection error so orchestrators restart cleanly.
- **Operational notes:** Server selection fails after 5s — pair with circuit breakers for user-facing degradation. Indexes are declared on hot queries; verify with `explain()` in perf tests.

### 7.2 Redis 7.2 (`redis` client 5.x)

- **What:** In-memory data store used four ways.
- **Why:** Sub-millisecond counters/cache, plus Streams/pub-sub/socket fan-out without adding Kafka or a separate queue.
- **How:**
  - **Cache:** feed lists (`lRange`), versioned search cache (`search:cache:{version}:{sha1}` with 120s TTL), admin feed config.
  - **Atomic counters:** likes/followers/unread via Redis operations; Mongo remains the durable record.
  - **Pub/sub:** notification fan-out to Socket.io.
  - **Streams:** task queue (next section).
  - **Socket adapter:** `@socket.io/redis-adapter` shares rooms across realtime instances.
- **Client config:** `REDIS_URL` (default `redis://localhost:6379`), single shared client per process, error logging, lazy `connectRedis()`.
- **Operational notes:** Rate limiter **fails open** if Redis is down (`if (!redisClient?.isOpen) return next()`) — availability over strictness.

### 7.3 Redis Streams + Worker

- **What:** Log-structured queue with consumer groups, acknowledgements, and a dead-letter stream.
- **Why:** At-least-once delivery with replay and crash recovery, using infrastructure we already run. Avoids operating Kafka for this scale.
- **How:**
  - Streams: `zuvo_tasks` and `zuvo_tasks:dlq` (override with `WORKER_STREAM_NAME` / `WORKER_DLQ_STREAM`).
  - Publish (`shared/infra/messageBus.js`) injects `traceparent` + `requestId`, then `XADD` with `MAXLEN ≈ 10000`.
  - Consumer group: `worker_group` (`WORKER_GROUP_NAME`); consumer id = host + pid.
  - Retries: `WORKER_MAX_RETRIES=3`; per-message lock `zuvo:worker:processed:{id}` with `WORKER_LOCK_TTL_SECONDS=60`.
  - Crash recovery: `XAUTOCLAIM` stalled entries every 30s (`RECOVERY_INTERVAL_MS`), min idle 60s, batch 50.
  - DLQ: max length 10000, parsed for `/admin/dlq` and replay/purge.
  - Handled types include `FEED_FANOUT`, `NOTIFICATION`, `SEARCH_INDEX`, `AI_POST_ENRICH`, `MODERATE_CONTENT`, `BEHAVIOUR_BATCH`, `EMAIL_SEND`, `SAVE_CHAT_MESSAGE`, `GDPR_USER_DELETE`.
- **Operational notes:** The original stream entry is acked **only after** the retry or DLQ write succeeds — no silent loss.

### 7.4 Qdrant

- **What:** Vector database with cosine similarity and payload filtering.
- **Why:** Purpose-built ANN search with filtering; no need to run Elasticsearch/OpenSearch.
- **How:** `qdrant-client` connects to `QDRANT_URL`, ensures collection `zuvo_posts` (128-dim, cosine), upserts post embeddings, searches with `exclude_id` for related posts. If Qdrant is unreachable, `VectorStore` falls back to an in-memory cosine list.

---

## 8. Service Dependency Matrix

| Service | Express | Mongo | Redis | Streams | Socket.io | AI/ML | Notable libs |
|---|---|---|---|---|---|---|---|
| Gateway | ✅ | — | ✅ (health/events) | ✅ (behaviour ingest) | proxy only | proxy | http-proxy-middleware, swagger, contract validator |
| Auth | ✅ | ✅ | ✅ (sessions/limits) | — | — | fraud score | bcrypt, JWT, Passport, nodemailer |
| Blog | ✅ | ✅ | ✅ (cache) | ✅ publish | — | assist/TL;DR/Q&A | slugify, Joi, audit |
| Interactions | ✅ | ✅ | ✅ counters | ✅ publish | — | — | atomic counters, reports |
| Media | ✅ | — | — | ✅ compress | — | alt-text | Multer, Cloudinary, fluent-ffmpeg* |
| Realtime | ✅ | ✅ (membership) | ✅ adapter | ✅ consume | ✅ server | — | socket.io, redis adapter |
| Feed | ✅ | ✅ | ✅ feed cache | ✅ consume | — | ranking | rank utilities |
| Search | ✅ | ✅ | ✅ versioned cache | ✅ consume | — | semantic/hybrid | regex escape, hybrid merge |
| Chat | ✅ | ✅ | ✅ unread | ✅ publish | — | smart replies | membership guard |
| Worker | ✅ | ✅ | ✅ | ✅ consumer | — | enrich/moderate | task recovery, admin routes |
| AI/ML | FastAPI | — | — | — | — | itself | Qdrant, httpx, prometheus-client |

\* `fluent-ffmpeg` is declared but not referenced; transcoding is delegated to Cloudinary HLS URLs.

---

## 9. AI/ML Service Deep Dive

### 9.1 FastAPI + Uvicorn + Pydantic v2

- **What:** Async Python API framework, ASGI server, validation layer.
- **Why:** First-class async I/O for LLM/vector calls, typed request/response models, auto-generated OpenAPI docs, and fast startup.
- **How:** `app/main.py` defines `FastAPI(...)`, Pydantic request models (`SummarizeRequest`, `AssistRequest`, `QARequest`, `EmbedRequest`, `SearchRequest`, `RelatedRequest`, `ChatRepliesRequest`, `MediaAltRequest`, …) and `/internal/ml/*` endpoints. `uvicorn` serves `app.main:app` on `:8008`.

### 9.2 httpx (provider calls)

- **What:** Async HTTP client.
- **Why:** Non-blocking calls to Gemini/OpenAI with explicit timeouts.
- **How:** `app/llm_provider.py` builds the provider URL, posts the prompt, and on any error returns the supplied fallback text.

### 9.3 Provider strategy: Gemini / OpenAI

- **What:** Managed LLM inference.
- **Why:** No GPU operations, predictable cost, strong general quality.
- **How:** `LLM_PROVIDER=gemini|openai` (default `gemini`), models `gemini-2.0-flash` / `gpt-4o-mini`. Keys from `GEMINI_API_KEY` / `OPENAI_API_KEY`.
- **Operational notes:** With no key configured, generation falls back to local extractive logic — the service never hard-fails.

### 9.4 Embeddings: deterministic hash fallback

- **What:** 128-dimensional SHA-256 n-gram hash embedding (`deterministic_embedding`).
- **Why:** Works offline, is reproducible in tests, costs nothing, and keeps Qdrant wiring exercised without an embedding API.
- **How:** Tokenize → drop stopwords → hash each token → sign → L2-normalize.
- **Operational notes:** This is **keyword-ish, not semantic**. Relevance claims are bounded by this fallback until a real embedding model is added.

### 9.5 Local NLP fallbacks

- `extractive_summary`: first N sentences, capped at 400 chars.
- `extract_keywords`: frequency-ranked tokens (≥3 chars, stopword-filtered).
- Used for TL;DR and tag suggestions when the provider is unavailable.

### 9.6 qdrant-client + prometheus-client + python-dotenv + pytest

- **qdrant-client:** collection bootstrap, upsert, search, health check.
- **prometheus-client:** `aiml_http_requests_total` counter and `aiml_http_request_duration_seconds` histogram exposed at `/metrics`.
- **python-dotenv:** loads `.env` (Qdrant URL, keys, provider).
- **pytest:** `tests/test_ai_ml.py`; CI runs `python -m pytest -q`.

### 9.7 AI service security

- **Internal token:** `verify_internal_token` guards `/internal/*` with `INTERNAL_SERVICE_TOKEN`.
- **Metrics:** `/metrics` requires `METRICS_SECRET` (503 when unset, 401 on mismatch) using constant-time comparison.
- **Trace:** middleware preserves/generates `X-Request-ID` and records latency/status.
- **Payloads:** Pydantic bounds inputs (`limit`, list sizes) and rejects malformed bodies.

---

## 10. Security Stack

| Control | Technology | Where | How |
|---|---|---|---|
| Password hashing | bcrypt 6 (cost factor from config) | Auth | `bcrypt.hash` / `compare` |
| Access tokens | jsonwebtoken 9 | Auth, all services | Short-lived JWT (`ACCESS_TOKEN_EXPIRY=15m`), verified by `authenticate` |
| Refresh tokens | JWT + SHA-256 hash stored on user | Auth | Rotated on every use; old token revoked; max 5 sessions pruned |
| Refresh cookie | cookie-parser + Express cookies | Auth | `httpOnly`, `secure` in prod, `sameSite=strict` prod / `lax` dev, `path=/` |
| Mobile refresh | Body token + SecureStore | Auth + Mobile | `isMobileClient(req)` returns refresh token in body; never logged |
| OAuth | Passport + passport-google-oauth20 | Auth | `session: false`, allowlisted callback, `state` validation |
| RBAC | Custom `authorize(...)` | All services | `user` / `admin` guards on `/admin/*` and destructive routes |
| Headers | Helmet 8 + Nginx headers | Gateway, Nginx | CSP, HSTS (prod), nosniff, frame-options, referrer-policy |
| CORS | `cors` | Gateway, services | `CORS_ORIGIN` allowlist; credentials enabled |
| Edge rate limiting | Nginx `limit_req` | Nginx | 30 r/s API (burst 50), 5 r/s auth (burst 10) |
| App rate limiting | `express-rate-limit` + Redis Lua limiter | Auth, Blog, Search, AI | Fixed windows; atomic `INCR`+`EXPIRE`; fails open on Redis outage |
| NoSQL injection | express-mongo-sanitize | `shared/domain/security.js` | Strips `$`/`.` from body and params |
| XSS | Custom `stripXSS` | `shared/domain/security.js` | Escapes `<`/`>` recursively (note: basic) |
| Input validation | Joi 18 | Shared + Auth | Declarative schemas per endpoint |
| Contract validation | openapi-request-validator | Gateway | Optional (`ENABLE_CONTRACT_VALIDATION=true`) schema enforcement |
| Internal isolation | Prefix blocking | Nginx + Gateway | `/api/v1/*/internal/*` → 404; gateway also rejects |
| Internal auth | `INTERNAL_SERVICE_TOKEN` | AI/ML + internal endpoints | Bearer token, constant-time compare |
| Metrics protection | `METRICS_SECRET` | All services | Fail-closed 503 when unset; 401 when wrong; timing-safe compare |
| Secrets | `SecretManager` | Shared | Provider-agnostic (`env` today, `vault` placeholder), cached with flush |
| Supply chain | GitGuardian, CodeRabbit | GitHub | Secret scanning + AI review on PRs |

**Known nuance:** the gateway itself does not rate-limit — if Nginx is bypassed (direct `:5000` exposure), only service-level limits apply. Keep the gateway private in production.

---

## 11. Observability Stack

### 11.1 OpenTelemetry + Jaeger

- **What:** Vendor-neutral tracing SDK + Jaeger backend/UI.
- **Why:** Follow one request across gateway → service → Mongo/Redis → stream → worker. Jaeger all-in-one keeps local setup trivial.
- **How:**
  - `shared/infra/tracing.js` starts `NodeSDK` with `getNodeAutoInstrumentations()` and a `JaegerExporter` (`JAEGER_ENDPOINT`, default `http://localhost:14268/api/traces`).
  - Services call `initTracing(SERVICE_NAME)` before connecting dependencies.
  - Stream messages carry `traceparent`; the worker starts `worker.process.{type}` spans.
  - `requestTrace` middleware stores `requestId` in `AsyncLocalStorage` and echoes `X-Request-ID`.
- **Operational notes:** `@opentelemetry/exporter-jaeger` is deprecated upstream; plan an OTLP migration (`:4317`).

### 11.2 Prometheus + prom-client

- **What:** Metrics exposition and scraping.
- **Why:** Golden signals, DLQ depth, and Redis latency with alerting.
- **How:** `shared/infra/metrics.js` registers:
  - `http_request_duration_seconds` (histogram, method/route/status)
  - `http_requests_total` (counter)
  - `redis_operation_duration_seconds` (histogram)
  - `zuvo_message_bus_events_total` (counter by service/stream/type)
  - `stream_dlq_total` (counter by stream)
  - Default process metrics.
  Each service exposes `/metrics` guarded by `requireMetricsAuth`; Prometheus scrapes and evaluates `backend/prometheus-alerts.yml`.
- **AI/ML:** `aiml_http_requests_total` + `aiml_http_request_duration_seconds`.

### 11.3 Winston structured logging

- **What:** JSON logger.
- **Why:** Machine-parseable logs with service/level/requestId; works with Docker log rotation.
- **How:** `shared/infra/logger.js`; every service logs start/finish with `requestId`, status, and duration. Compose uses `x-logging` (`max-size: 10m`, `max-file: 5`).

### 11.4 Health & readiness

- **What:** `/health` (liveness) and `/ready` (dependency readiness).
- **Why:** Correct orchestration restarts and traffic gating.
- **How:** `HealthCheck.getReady()` checks Mongo (`readyState === 1`) and Redis (`ping`); AI/ML additionally reports Qdrant (`UP` or `FALLBACK_MEMORY`).

---

## 12. Resilience Stack

| Mechanism | Tech | Configuration | Behavior |
|---|---|---|---|
| Circuit breaker | Opossum 9 | 3s timeout, 50% error threshold, 10s reset | `CLOSED → OPEN → HALF_OPEN`; cached/fallback payloads |
| Retries | Worker logic | Max 3, backoff via requeue | Retry then DLQ |
| DLQ | Redis Stream | `zuvo_tasks:dlq`, max 10k | Inspect/replay/purge via `/admin/dlq` |
| Stalled recovery | `XAUTOCLAIM` | 60s idle, 30s interval, batch 50 | Reclaims crashed consumer messages |
| Idempotency | Per-message lock | `zuvo:worker:processed:{id}`, TTL 60s | Prevents double processing |
| Cache fallback | Redis | Cached profile/feed | Serves last-known-good on failure |
| Graceful degradation | Design | Fallbacks everywhere | Feed/AI/search degrade instead of cascading |
| Fault injection | Custom middleware | `FAULT_INJECTION` env | Enable via `faultInjection` in tests |

Canonical fallback example: `getUserProfile` returns the cached Redis profile or `{ id, name: "Unknown User", isFallback: true }` instead of hanging.

---

## 13. Infrastructure & Delivery

### 13.1 Docker + Compose

- **Local** (`backend/docker-compose.yml`): Mongo, Redis, Jaeger, Qdrant, AI/ML, plus all services and gateway built from source.
- **Production** (`docker-compose.prod.yml`): pinned images (`mongo:7.0`, `redis:7.2-alpine`, `qdrant/qdrant:latest`, `jaegertracing/all-in-one`, `prom/prometheus`, `nginx:1.25-alpine`), `restart: always`, named volumes (`mongo-data`, `redis-data`, `qdrant-data`, `prometheus-data`), isolated `zuvo-network`.
- **Health checks:** Mongo (`mongosh ping`) and Redis (`redis-cli ping`) have compose health checks; application services expose `/health` for external orchestrators.
- **Operational notes:** Local uses `mongo:latest`/`redis:latest`; production is pinned — keep them in sync when debugging version-specific behavior.

### 13.2 Nginx 1.25

- **What:** Edge reverse proxy.
- **Why:** TLS termination point, static compression, coarse rate limiting, WebSocket upgrades, and request-size limits.
- **How:**
  - Upstreams: `frontend:3000`, `gateway:5000` with `keepalive 32`.
  - `client_max_body_size 50M` for media.
  - Rate zones: `api_limit` 30 r/s, `auth_limit` 5 r/s.
  - Explicit 404 for `/api/v1/*/internal/*`.
  - `/socket.io/` with `Upgrade`/`Connection` headers and 24h read/send timeouts.
  - Security headers at the edge.

### 13.3 GitHub Actions

| Job | Runtime | Command | Purpose |
|---|---|---|---|
| `backend-test` | Node 20 | `npm test` | Unit/resilience/safety/AI-client tests |
| `web-build` | Node 20 | `npm run build` | Next.js compile |
| `mobile-check` | Node 20 | `npx tsc --noEmit` | Type safety |
| `ai-ml-test` | Python 3.11 | `python -m pytest -q` | AI service tests |

- CodeRabbit reviews PRs; GitGuardian scans secrets.
- **Gaps:** no lint job, no integration/E2E, no coverage threshold, no security/dependency scan, no perf gate (see `TEST_PLAN.md`).

### 13.4 Load testing

- **k6** scripts in `backend/load-tests/` (`basic-load.js`, `login-stress.js`) with a `p(95) < 500ms` threshold and staged ramp (20 VUs → 0). Not yet a CI gate.

---

## 14. Configuration Reference

### 14.1 Shared (all services)

| Variable | Purpose | Default |
|---|---|---|
| `MONGODB_URI` / `MONGO_URI` | Mongo connection | `mongodb://localhost:27017` |
| `DB_NAME` | Database name | `zuvo` |
| `REDIS_URL` | Redis connection | `redis://localhost:6379` |
| `SERVICE_NAME` | Metrics/log/trace label | per service |
| `ACCESS_TOKEN_SECRET` / `REFRESH_TOKEN_SECRET` | JWT signing | none (required) |
| `ACCESS_TOKEN_EXPIRY` / `REFRESH_TOKEN_EXPIRY` | Token lifetimes | `15m` / `7d` |
| `JAEGER_ENDPOINT` | Trace export | `http://localhost:14268/api/traces` |
| `METRICS_SECRET` | `/metrics` bearer | unset → endpoint disabled |
| `INTERNAL_SERVICE_TOKEN` | Internal call auth | none |
| `CORS_ORIGIN` | Allowed web origin | `http://localhost:3000` |
| `ENABLE_CONTRACT_VALIDATION` | Gateway schema checks | `false` |

### 14.2 Service-specific

| Service | Variables |
|---|---|
| Auth | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` |
| Blog | JWT secrets, Mongo/Redis, AI base URL |
| Media | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` |
| Worker | `WORKER_STREAM_NAME`, `WORKER_GROUP_NAME`, `WORKER_DLQ_STREAM`, `WORKER_MAX_RETRIES`, `WORKER_LOCK_TTL_SECONDS`, `WORKER_RECOVERY_*` |
| AI/ML | `PORT=8008`, `QDRANT_URL`, `QDRANT_COLLECTION`, `LLM_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `INTERNAL_SERVICE_TOKEN`, `METRICS_SECRET` |
| Web | `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_REALTIME_URL` |
| Mobile | `EXPO_PUBLIC_API_URL` (Android emulator defaults to `10.0.2.2`) |
| Gateway | `*_SERVICE_URL` for each downstream, `GATEWAY_PORT`, `AI_ML_SERVICE_URL`, `METRICS_SECRET` |

Secrets resolve through `SecretManager` (env today; Vault is a placeholder). Precedence is always **process env → `.env` defaults**.

---

## 15. End-to-End Flows with Tech Touchpoints

### 15.1 Browser request

1. Browser → **Nginx** (gzip, rate limit, security headers).
2. Nginx → **Gateway** (proxies `/api/*`, 64 kb JSON limit, `X-Request-ID`).
3. Gateway → service via **http-proxy-middleware** (keep-alive, 60s timeout).
4. Service middleware: **requestTrace → prom-client → faultInjection → compression → JSON → security → Joi → route**.
5. **Mongoose** read/write + **Redis** cache/counter.
6. Response with `X-Request-ID`; **Winston** logs request finish; **OTel** exports spans to **Jaeger**.

### 15.2 Login + silent refresh (web)

1. `POST /auth/login` → **bcrypt** verify → JWT access token + refresh JWT.
2. Refresh token hashed and stored on the user (**Mongoose**), max 5 sessions.
3. Refresh returned as **HttpOnly cookie** (web) or body (mobile).
4. Client stores access token in memory; **Axios** retries 401s through a single-flight refresh.
5. Rotation revokes the old refresh token; reuse attempts fail.

### 15.3 Post creation + fan-out

1. **Blog** validates (Joi), sanitizes, persists to **Mongo**, emits `POST_CREATE` via **MessageBus**.
2. **Redis Streams** stores the event with `traceparent`/`requestId` (MAXLEN 10k).
3. **Worker** consumer group claims it, starts an OTel span, and runs `SEARCH_INDEX`, `FEED_FANOUT`, `AI_POST_ENRICH`, `MODERATE_CONTENT`.
4. Feed caches (`lRange`) and the **search cache version** are updated/invalidated.
5. Failure → retry (max 3) → **DLQ**; replay via **/admin**.

### 15.4 Like → notification

1. **Interactions** updates **Redis** counters + **Mongo** relationship.
2. Publishes `NOTIFICATION` to **Streams**.
3. **Worker** forwards to **Redis pub/sub**.
4. **Realtime** (Socket.io + **Redis adapter**) emits to `user:{id}`.
5. Client updates optimistically (**React** web / **Reanimated** mobile).

### 15.5 Chat

1. Socket handshake verifies JWT (**jsonwebtoken**); joins `user:{id}`.
2. `chat:join` verifies conversation membership (`canJoinConversation`) before joining `room:{conversationId}`.
3. Message persists via **Mongoose**; `SAVE_CHAT_MESSAGE` is a durability fallback.
4. Unread counts in **Redis**; smart replies from **AI/ML**.

### 15.6 Search

1. **Search** builds a versioned cache key (`sha1` of query parts).
2. Text path: escaped regex on **Mongo** (`escapeRegex` prevents ReDoS/injection).
3. Semantic path: **Qdrant** top-k by cosine; results merged (`mergeHybridResults`).
4. Cache TTL 120s; worker bumps the version key on writes.

### 15.7 Media upload

1. Client compresses (**browser-image-compression**).
2. **Multer** streams to **Cloudinary** with MIME allowlist and size caps (10 MB image/audio/doc, 100 MB video).
3. **Cloudinary** stores under `blogging-app/{userId}` with auto quality/format.
4. Playback uses Cloudinary signed/HLS URLs; **expo-video** / `<video>` render it.

### 15.8 Behaviour telemetry

1. Clients queue events (`trackBehaviourEvent`, flush at 10 or 5s).
2. `POST /api/v1/events/batch` (authenticated, schema-checked).
3. Gateway publishes to Redis Streams; **Worker** aggregates into analytics.

---

## 16. Why These Choices (and What Was Traded Off)

| Decision | Alternatives | Why Zuvo chose it | Trade-off |
|---|---|---|---|
| Express 5 | Fastify, NestJS | Ubiquity, middleware ecosystem, v5 async errors | Lower raw throughput than Fastify; weaker structure than Nest |
| MongoDB | PostgreSQL | Flexible post/media shapes, fast iteration | Weaker relational integrity; manual counter reconciliation |
| Redis Streams | Kafka, RabbitMQ | Reuses Redis; consumer groups + DLQ are enough | Lower throughput/retention than Kafka; no partitions |
| HTTP proxy gateway | gRPC, service mesh | Simple, debuggable, works with browser clients | No typed contracts at runtime; HTTP overhead |
| Socket.io | Raw WebSocket, SSE | Rooms, reconnect, fallbacks, Redis adapter | Heavier client; non-standard protocol |
| Qdrant | pgvector, Atlas Vector | Dedicated ANN, payload filters, simple Docker | Another service to operate |
| Gemini/OpenAI | Self-hosted LLM | No GPU ops, strong quality | Cost, latency, external dependency (always fallback-safe) |
| Hash embeddings | OpenAI embeddings | Zero cost, offline, deterministic tests | Not truly semantic |
| JWT + rotation | Server sessions | Stateless scaling, mobile-friendly | Revocation needs DB lookups; token handling is subtle |
| Next.js App Router | SPA (Vite) | SEO + SSR + routing | Server runtime required; build-time env baking |
| Expo | Bare RN / native | Speed, OTA, one codebase | Native module limits; SDK upgrade coupling |
| Tailwind | CSS-in-JS | Fast, consistent, no runtime cost | Markup verbosity; token duplication with mobile |
| Opossum | Polly-style libs | Mature Node breaker with events | Per-process state; needs tuning |
| Nginx rate limits | Gateway middleware | Cheapest place to shed load | Only protects traffic that goes through Nginx |

---

## 17. Version Matrix & Upgrade Notes

| Component | Current | Pin location | Upgrade note |
|---|---|---|---|
| Node.js | 20 LTS | CI + Dockerfiles | Move to 22 LTS after dependency audit |
| Python | 3.11 | CI + AI Dockerfile | 3.12 is compatible with the pinned libs |
| MongoDB | 7.0 (prod) | `docker-compose.prod.yml` | Align local `latest` to 7.0 |
| Redis | 7.2 | prod compose | Align local `latest` to 7.2 |
| Express | 5.2 | gateway/service manifests | Check middleware compat before minor bumps |
| Mongoose | 9.2 | shared manifest | Major bumps need migration review |
| Next.js | 14.2.5 | Web manifest | App Router APIs change across majors |
| React (web/mobile) | 18 / 19.1 | manifests | Different majors — do not share components blindly |
| Expo SDK | 54 | mobile manifest | Upgrade RN + React + Expo together |
| Tailwind | 3.4 | Web manifest | v4 changes config format |
| OTel SDK | 0.53 | shared manifest | Migrate Jaeger exporter → OTLP |
| FastAPI | ≥0.115 | `requirements.txt` | Pydantic v2 required |

---

## 18. Known Tech Debt & Risks

| Item | Impact | Recommendation |
|---|---|---|
| `@opentelemetry/exporter-jaeger` deprecated | Future breakage | Switch to OTLP exporter (`:4317`) |
| 128-dim hash embeddings | Semantic search is keyword-ish | Add a real embedding model behind the same interface |
| `xss-clean` and `crypto-js` declared but unused | Supply-chain surface | Remove or use; custom `stripXSS` is basic |
| `fluent-ffmpeg` declared but unused | Image size/CVEs | Remove; transcoding is Cloudinary-side |
| `lottie-react-native` unused | Bundle size | Remove or wire empty states |
| Local images `latest` vs pinned prod | Environment drift | Pin local Mongo/Redis versions |
| Gateway depends on Nginx for rate limits | Direct `:5000` exposure is weakly limited | Keep gateway private; add gateway limiter if exposed |
| Mobile refresh token in response body | Risk if logs capture bodies | Ensure body logging is disabled; rotate aggressively |
| Basic custom XSS stripping | Misses encoded/attribute payloads | Use a maintained sanitizer on render |
| Token/secret manager Vault path is a placeholder | No real secret backend | Implement Vault/AWS Secrets Manager before prod hardening |
| No shared types between web/mobile | Contract drift | Generate types from OpenAPI |
| No coverage/E2E/security gates | Regressions possible | Execute `TEST_PLAN.md` Appendix B |
| Duplicate dependency declarations across workspaces | Version skew | Consolidate via npm workspaces / single lockfile |

---

## 19. Maintenance Playbook

| Task | Command / Location |
|---|---|
| Run everything locally | `docker compose -f backend/docker-compose.yml up -d` |
| Run unit/resilience tests | `cd backend && npm test` |
| Run AI tests | `cd backend/services/ai-ml && python -m pytest -q` |
| Add a service dependency | Edit the service `package.json`, then `npm install` at `backend/` (workspaces) |
| Change design tokens | `Web/tailwind.config.ts` + `Web/src/app/globals.css` + `MobileApp/ZuvoMobile/constants/theme.ts` |
| Change an API contract | Update route + `@openapi` JSDoc + `documentation/API_REFERENCE.md` |
| Change stream behavior | `backend/services/worker/src/taskRecovery.js` + `WORKER_*` env |
| Rotate secrets | Update env/secret backend; restart services; `SecretManager.flushCache()` |
| Upgrade Node deps | `cd backend && npm update` (or per workspace), re-run tests + CI |
| Upgrade mobile SDK | Expo SDK upgrade flow (RN + React together), then `npx tsc --noEmit` |


---

## 20. Super-App Planned Extensions (Phases 1–5 Architecture)

Per ADRs `#119`–`#122` (`Discussions #149`–`#154`), Zuvo expands across three additional backend services and a real-time media server while reusing the existing Gateway, Redis Streams, MongoDB, Qdrant, and `@zuvo/shared` kernel:

| Component | Port | Responsibility | Verification Target |
|---|---|---|---|
| **Marketplace Service** (`services/marketplace`) | `:8009` | Sell / Rent / Service listings, MongoDB `2dsphere` geo queries, Offer/Booking negotiation state, Verified Reviews | Phase 5 (`#145`–`#147`) |
| **Live & Call Service** (`services/live`) | `:8011` | Scoped LiveKit token minting (`livekit-server-sdk`), `CallSession` & `LiveStream` lifecycle, Egress webhooks | Phase 4 (`#142`–`#144`) |
| **Community & Org Service** (`services/community-org`) | `:8012` | Organization pages, Admin team RBAC (`X-Act-As-Org`), Easy-Apply Jobs, Communities, Rules Engine & Automod | Phase 3 (`#138`–`#141`) |
| **LiveKit SFU + Egress** (`backend/docker-compose.yml`) | `:7880` | WebRTC SFU for 1:1/Group Calls, Audio Spaces, Live Co-Hosts, and WebRTC → HLS (`.m3u8`) broadcasting | Phase 4 (`#142`) |
| **Mobile Dev Builds** (`eas.json` + `expo-dev-client`) | — | Native WebRTC bindings (`@livekit/react-native`), CallKit/InCallManager, gated from Expo Go via capability detection | Phase 4 (`#119`, `#143`) |

> **Gateway Note:** Helmet CSP directives in `backend/gateway/server.js` must allow configured `LIVEKIT_PUBLIC_URL`, `MEDIA_CDN_ORIGINS`, and wallpaper image origins (`#127`) when Phase 4 rolls out.
