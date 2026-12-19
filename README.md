# Zuvo 🚀
[![CI Pipeline](https://github.com/PARASMANI-KHUNTE/Zuvo/actions/workflows/ci.yml/badge.svg)](https://github.com/PARASMANI-KHUNTE/Zuvo/actions/workflows/ci.yml)
[![Node.js Version](https://img.shields.io/badge/Node.js-20.x_LTS-green.svg)](https://nodejs.org/)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Zuvo** is an event-driven, distributed microservices platform for high-concurrency blogging, real-time social engagement, and content delivery.

Engineered with a focus on **Resilience (Circuit Breakers)**, **Distributed Observability (OpenTelemetry & Jaeger)**, and **Failure Isolation**, Zuvo demonstrates production architectural patterns for scaling multi-service systems without cascading outages.

---

## ⚡ 2-Minute Quickstart (Verify It Works)

You can launch the complete ecosystem (Database, Cache, Telemetry, and Microservices) locally in two minutes:

### 1. Prerequisites
- Docker & Docker Compose installed
- Node.js 20+ installed

### 2. Run with Docker Compose
```bash
# Clone the repository
git clone https://github.com/PARASMANI-KHUNTE/Zuvo.git
cd Zuvo

# Start the complete stack (MongoDB, Redis, Qdrant, LiveKit, Gateway, and 13 microservices)
docker compose -f backend/docker-compose.yml up -d

# Verify containers are healthy
docker compose -f backend/docker-compose.yml ps
```

### 3. Run Automated Tests
Verify circuit breakers, authentication, security hardening, and Web/Mobile utilities:
```bash
# Backend (170 tests across Node services)
cd backend && npm test

# AI/ML Service (4 pytest tests)
cd backend/services/ai-ml && python -m pytest -q

# Web (5 unit tests + typecheck + lint)
cd Web && npm test && npx tsc --noEmit && npx eslint --max-warnings 0 src

# Mobile (9 unit tests + typecheck + lint)
cd MobileApp/ZuvoMobile && npm test && npx tsc --noEmit && npx expo lint
```
*Total: **188 automated tests** passing across Backend, AI/ML, Web, and Mobile — see [`documentation/TEST_PLAN.md`](documentation/TEST_PLAN.md) for the full strategy.*

### 4. Staged Load & Failure Testing
Once the stack is running, run the zero-dependency Node.js staged load & security probe runner (`10 -> 25 -> 50 -> 100` concurrent VUs):
```bash
node backend/load-tests/staged-load.js --base-url=http://localhost:5000 --email=alex@zuvo.dev --password="$LOAD_TEST_PASSWORD" --stages=10,25,50,100 --duration=8
```
k6 scripts (`backend/load-tests/basic-load.js`, `backend/load-tests/login-stress.js`) are also provided for teams using k6.

#### Verified Local Benchmarks (Docker Desktop 29.5.2, 20 containers)

**Unthrottled `200 OK` Benchmark (`--base-url=http://127.0.0.1:5000 --mode=read`, 8s/stage, `11,588` real `200 OK` requests, `0` errors, `0` timeouts, `0` `429`s)** after tuning gateway `maxSockets: 256`, `keepAliveTimeout: 65s`, MongoDB `maxPoolSize: 30`, and configurable rate limits:

| Stage (VUs) | Requests | `200 OK` RPS | Error % | Timeouts | `429`s | p50 (ms) | p95 (ms) | p99 (ms) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **10** | 3,136 | **390.9** | 0% | 0 | 0 | 23.1 | **47.0** | **63.0** |
| **25** | 2,854 | **354.3** | 0% | 0 | 0 | 65.7 | 122.9 | 170.2 |
| **50** | 2,720 | **334.8** | 0% | 0 | 0 | 140.4 | 229.8 | 357.3 |
| **100** | 2,878 | **349.0** | 0% | 0 | 0 | 224.5 | 371.8 | 2,930.4 |

*Prior default-limit run (`http://localhost:5000`, `13,678` requests): `317.9 / 276.8 / 445.4 / 513.2` total RPS (including `111 / 277 / 780 / 1,049` fast `429` rejections from single-IP limits on Blog/Search/Explore, and 5 Windows `localhost` IPv6 loopback timeouts at 25 VUs).*

- **Security & failure probes (`7/7` passed)**: unauthenticated `/feed` (`401`), invalid stream `ObjectId` (`400`), direct & URL-encoded `/internal/` bypass routes (`404`), invalid marketplace geo bounds (`400`), and malformed JSON (`400`).
- **E2E smoke (`21/21` passed)** + full micro-post CRUD cycle (`create -> read -> edit -> like -> unlike -> save -> delete`).
- **AI/ML outage resilience**: with `backend-ai-ml-1` stopped, `/feed/for-you`, `/search`, `/blogs`, and `/auth/me` all stayed `200` with zero cascading failures.
- **Methodology note**: Targeting `127.0.0.1` avoids Windows Node `localhost` IPv6 (`::1`) loopback stalls in Docker Desktop. Single-host container runs still show `p99` tail queuing at `100` VUs (`2.9s`); horizontal replicas and a larger seeded DB (`10k+` posts) are recommended before high-traffic production rollout.

### 5. Interactive Endpoints
- **API Gateway & Swagger Docs**: [http://localhost:5000/api-docs](http://localhost:5000/api-docs) (disabled in production unless `ENABLE_API_DOCS=true`)
- **Jaeger Distributed Tracing UI**: [http://localhost:16686](http://localhost:16686)
- **Prometheus Metrics**: [http://localhost:5000/metrics](http://localhost:5000/metrics) (and `:8000`–`:8012/metrics`; requires `Authorization: Bearer $METRICS_SECRET` when configured; alerts in `backend/observability/prometheus-alerts.yml`)
- **Production Compose**: [`docker-compose.prod.yml`](docker-compose.prod.yml) behind [`nginx/nginx.conf`](nginx/nginx.conf)
- **Admin Control Center**: Web `/admin` (or `GET http://localhost:5000/admin/dlq`, `/admin/analytics`, `/admin/audit-logs` with admin JWT) & Mobile `Settings -> Admin Console`
- **Gateway Health Check**: [http://localhost:5000/health](http://localhost:5000/health)

---

## 🏗️ System Architecture

Zuvo is partitioned into **13 specialized microservices** (12 Node.js + 1 Python FastAPI AI/ML service) coordinated through an **API Gateway**, **LiveKit** (WebRTC SFU), **Qdrant** (vector DB), and a shared infrastructure kernel (`@zuvo/shared`).

```mermaid
graph TD
    Client([Web & Mobile Clients]) -->|HTTPS / WSS| Gateway[API Gateway :5000]
    
    subgraph Internal Microservices
        Gateway -->|Proxy / Auth| AuthSvc[Auth Service :8000]
        Gateway -->|Proxy| BlogSvc[Blog Service :8001]
        Gateway -->|Proxy| FeedSvc[Feed Service :8005]
        Gateway -->|Proxy| ChatSvc[Chat Service :8007]
        Gateway -->|Proxy| MediaSvc[Media Service :8003]
        Gateway -->|Proxy| InteractionsSvc[Interactions Service :8002]
        Gateway -->|Proxy| SearchSvc[Search Service :8006]
        Gateway -->|WebSocket Upgrade| RealtimeSvc[Realtime Service :8004]
        Gateway -->|Admin / Telemetry| WorkerSvc[Worker Service :8010]
    end

    BlogSvc & FeedSvc & SearchSvc & ChatSvc & WorkerSvc -->|Internal HTTP| AiMlSvc[AI/ML Service :8008]
    AiMlSvc --> Qdrant[(Qdrant Vector DB :6333)]
    AuthSvc & BlogSvc & ChatSvc & MediaSvc --> Mongo[(MongoDB Cluster)]
    FeedSvc & ChatSvc & RealtimeSvc & WorkerSvc --> Redis[(Redis Cache & Streams)]
    WorkerSvc -->|Async Job Processing| Redis
    
    Gateway & AuthSvc & BlogSvc & FeedSvc -.->|OTLP gRPC| Jaeger[Jaeger Distributed Tracing]
    Gateway & AuthSvc & BlogSvc & FeedSvc & WorkerSvc -.->|Scrape /metrics| Prometheus[Prometheus :9090]
```

### Microservices Directory:
1. **API Gateway (`gateway`)**: Single public ingress, rate limiting, Helmet security headers, Swagger documentation, WebSocket upgrade routing, and `/api/v1/events/batch` telemetry ingestion.
2. **Auth Service (`services/auth`)**: JWT rotation, password hashing with bcrypt, Google OAuth, role-based access control (`user`, `admin`), and admin user management (`/admin/users`).
3. **Blog Service (`services/blog`)**: Post authoring, drafts, markdown rendering, taxonomy tags, AI writing assist/TL;DR/Q&A integration, moderation queue, and audit logging.
4. **Chat Service (`services/chat`)**: 1-on-1 and group conversations, block enforcement, Redis unread counters, and smart reply suggestions.
5. **Feed Service (`services/feed`)**: Chronological (`/feed`) and personalized AI-ranked (`/feed/for-you`) timelines with Redis caching and admin ranking overrides (`/feed/admin/config`).
6. **Interactions Service (`services/interactions`)**: Atomic counters for likes, bookmarks, comments/replies, follow requests, user safety (`block`, `mute`, `report`), and admin report moderation.
7. **Media Service (`services/media`)**: Streaming file uploads via Multer, Cloudinary storage, AI alt-text generation, and FFmpeg video transcoding pipelines.
8. **Realtime Service (`services/realtime`)**: Socket.io cluster using `@socket.io/redis-adapter` for multi-node event broadcasts, typing indicators, and push updates.
9. **Search Service (`services/search`)**: Hybrid full-text/regex + Qdrant semantic search with versioned Redis caching.
10. **Worker Service (`services/worker`)**: Redis Streams consumer (`zuvo_tasks` / `zuvo_tasks:dlq`) for feed fan-out, notifications, search cache invalidation, AI enrichment, moderation, behaviour aggregation, VOD archiving, listing indexing, GDPR scrubbing, and `/admin/*` ops APIs.
11. **AI/ML Service (`services/ai-ml`)**: Python FastAPI service backed by Qdrant for embeddings, semantic search, related posts, writing assist, TL;DR/Q&A, smart chat replies, feed ranking, auth/listing fraud scoring, and text/media moderation.
12. **Community & Org Service (`services/community-org`, `:8012`)**: Organizations (multi-tenant RBAC with `Acting-As-Org` context), communities (public/restricted/private with moderator queues & rules), job postings, and recruiter applicant workflows.
13. **Live & Calls Service (`services/live`, `:8011`)**: LiveKit-backed video live streams, co-host approvals, audio Spaces, 1-on-1/group voice & video calls, and SHA-256-verified LiveKit webhooks.
14. **Marketplace Service (`services/marketplace`, `:8009`)**: Classified listings (`sell`/`rent`/`service`), geospatial search, saved listings, verified seller reviews, chat-native offers, and escrow intent hooks.

> **Client Parity Note**: Web (`Web/`) supports full LiveKit video/audio rooms, HLS/VOD playback, and multi-column Explore Masonry/Mosaic. Mobile (`MobileApp/ZuvoMobile/`) runs in Expo Go with REST/Socket.IO control rooms for Live/Spaces/Calls (native LiveKit WebRTC media requires an Expo dev build) and a custom lightweight Markdown renderer.

### Shared Infrastructure Kernel (`@zuvo/shared`)
All services import one governance layer instead of duplicating logic:

- **`domain/`** — Mongoose models (`User`, `Post`, `Comment`, `Like`, `Relationship`, `SavedPost`, `Conversation`, `Message`, `Notification`, `Report`, `HiddenPost`), auth/RBAC helpers, validation, rate limiting, audit logging, soft delete, API versioning, and post-author hydration.
- **`infra/`** — Opossum circuit breakers (`internalServices.js`), Redis Streams message bus, OpenTelemetry tracing, Prometheus metrics (+ `METRICS_SECRET` guard), health/readiness probes, Winston JSON logging, secrets loading, and a fault-injection harness used by tests.

---

## 🎨 Design System

Zuvo is **dark-first and monochrome** on both clients. Web and Mobile share the same token language, so a component ported from one client to the other keeps its visual identity.

| Layer | Web (`Web/`) | Mobile (`MobileApp/ZuvoMobile/`) |
|---|---|---|
| Framework | Next.js 14 App Router, React 18, TypeScript | Expo SDK 54, React Native 0.81, React 19 |
| Styling | Tailwind + CSS variables (`globals.css`) | React Native StyleSheet + shared tokens (`constants/theme.ts`) |
| Motion | Framer Motion | Reanimated 4 + native haptics |
| Blur/glass | `backdrop-filter` (`.glass-panel`) | `expo-blur` surfaces |
| Icons | `lucide-react` | `@expo/vector-icons` / `expo-symbols` |
| Data/API | `axios` + `socket.io-client` | `axios` + `socket.io-client` |
| Token storage | HttpOnly refresh cookie | `expo-secure-store` |
| Media | Native `<img>`/`<video>` + markdown | `expo-image`, `expo-video`, `expo-image-picker` |
| Navigation | Sidebar + navbar, responsive breakpoints | Bottom tabs + stack routes, modal compose |

**Core tokens (identical across clients):**

| Role | Value |
|---|---|
| Background | `#09090B` (mobile `#0A0A0B`) |
| Surface / subtle / elevated | `#111113` / `#18181B` / `#1F1F23` |
| Primary / foreground | `#FFFFFF` / `#09090B` |
| Secondary / muted | `#A1A1AA` / `#71717A` |
| Border | `rgba(255,255,255,0.08)`–`0.14` |
| Radius / motion | Pills and `1rem` panels; 150–200 ms micro-transitions |

> **Note:** `documentation/PRODUCT_SPEC.md` still describes the original "Neon Dark / deep purple" direction. The shipped UI is the monochrome zinc system above; the spec is being reconciled.

---

## 🔄 Core Workflows

### 1. Request lifecycle
`Client → Gateway (Helmet, CORS, rate limit, request ID, contract validation) → service (auth, validation, audit) → MongoDB / Redis → response`.
Internal service-to-service calls run through circuit breakers and propagate the same trace context.

### 2. Authentication & sessions
Register → email verification → login → **short-lived access JWT + rotating refresh token in an HttpOnly cookie** → silent refresh → logout / revoke. Google OAuth uses an allowlisted redirect URI. Password reset is OTP-based with brute-force throttling. RBAC distinguishes `user` and `admin`.

### 3. Post creation → fan-out (async)
1. Blog Service persists the post (draft or published) and publishes `POST_CREATE` to Redis Streams (`zuvo_tasks`).
2. Worker consumes the task and runs `SEARCH_INDEX`, `FEED_FANOUT` (post IDs pushed to follower feed caches), `AI_POST_ENRICH` (embeddings + tags), `MODERATE_CONTENT`, and media processing.
3. Failed tasks retry with backoff and land in `zuvo_dlq` for replay.

### 4. Interaction → realtime notification
Interactions Service updates Redis counters and MongoDB relationships → publishes `NOTIFICATION` → Worker forwards to the Redis pub/sub channel → Realtime Service emits the Socket.io event to the recipient's room.

### 5. Feed read
`/api/v1/feed` serves the cached chronological graph; `/api/v1/feed/for-you` calls the AI/ML ranker; admin ranking overrides are stored via `/api/v1/feed/admin/config`. Caches invalidate on new posts, follows, and hidden content.

### 6. Chat
1:1 and group conversations persist over HTTP or WebSocket (`SAVE_CHAT_MESSAGE` fallback), with Redis unread counters, membership/block checks, typing indicators, and smart-reply suggestions from AI/ML.

### 7. Media pipeline
Streamed upload → Cloudinary → optional FFmpeg HLS transcode → AI alt-text/caption → `media` served through download/stream endpoints.

### 8. AI/ML pipeline
Content is embedded into Qdrant for hybrid search, related posts, TL;DR, article Q&A (RAG), writing assist, smart replies, ranking, fraud scoring, and moderation. If the service is down, callers degrade gracefully via circuit-breaker fallbacks.

### 9. Admin & operations
`/admin` exposes DLQ listing/replay/purge, behaviour analytics, audit logs, user management, report/moderation queues, feed ranking controls, and GDPR user deletion.

---

## ✨ Feature Inventory

| Area | Capabilities | Web | Mobile |
|---|---|---|---|
| Auth & identity | Email/password, Google OAuth, email verification, OTP reset, onboarding, refresh rotation, session management, RBAC | ✅ | ✅ |
| Posts | Markdown, drafts, edit, soft delete, tags + suggestions, media previews, AI writing assist, markdown preview, TL;DR, article Q&A | ✅ | ✅ |
| Feeds | Chronological home, AI "For You", explore, trending, suggested users, infinite scroll, skeletons | ✅ | ✅ |
| Social | Optimistic likes, bookmarks/saved, threaded comments (edit/delete), follow/requests, follower lists, share links | ✅ | ✅ |
| Safety | Block, mute, report (post/comment/user), hidden posts, moderation queue | ✅ | ✅ |
| Chat | 1:1 + groups, history, typing indicators, unread badges, smart replies | ✅ | ✅ |
| Notifications | Realtime + persisted, filters, unread count, mark-all-read, pagination | ✅ | ✅ |
| Search | Posts/users/tags, hybrid semantic search, related posts, trending, suggestions | ✅ | ✅ |
| Shorts | Vertical video feed with like/share | ✅ | ✅ |
| Profiles & settings | Avatar/banner, bio/name/location/website, follower stats, account settings | ✅ | ✅ |
| Admin | Dashboard, user management, DLQ replay/purge, analytics, audit logs, moderation queue, feed config | ✅ | ✅ |
| Platform extras | SEO/SSR and web error boundaries / native haptics, secure storage, image picker, native video | ✅ | ✅ |

---

## 🧭 What Makes Zuvo Different

1. **Distributed-systems engineering, not CRUD.** Gateway-only ingress, 10 services, Redis Streams with consumer groups + DLQ, circuit breakers with cached fallbacks, and fault-injection tests that assert breaker transitions.
2. **AI/ML is a first-class service.** A dedicated FastAPI + Qdrant tier powers ranking, hybrid search, RAG Q&A, smart replies, moderation, and fraud scoring — wired into the worker pipeline, not bolted on in the frontend.
3. **Resilience is verified.** Breaker `CLOSED → OPEN → HALF_OPEN` behavior, fallback payloads, and DLQ recovery are covered by automated tests.
4. **One shared kernel, ten services.** Models, validation, rate limiting, audit, soft delete, and versioning cannot drift per service.
5. **Safety and compliance built in.** Block/mute/report, human review queue, audit logs, fraud detection, and GDPR deletion.
6. **Observability-first.** Metrics on every service, end-to-end Jaeger traces, request IDs on every hop, and admin-operable DLQ/analytics.
7. **True web + mobile parity.** Same API, same feature set (including Shorts, admin, saved, and AI writing), and one shared design-token language.

---

## 🛡️ Failure Isolation & Circuit Breakers

In distributed systems, the most dangerous failure mode is a **cascading outage**—where one slow or dead microservice exhausts thread pools across the entire cluster.

Zuvo implements **Opossum Circuit Breakers** inside `@zuvo/shared/infra/internalServices.js`:

```mermaid
stateDiagram-v2
    [*] --> CLOSED
    CLOSED --> OPEN : 50% failures or >3s latency
    note right of OPEN : Fails fast immediately.\nExecutes fallback.\nZero load on downstream.
    OPEN --> HALF_OPEN : After 10s cooldown
    HALF_OPEN --> CLOSED : Probe request succeeds
    HALF_OPEN --> OPEN : Probe request fails
```

### Real Failure Behavior:
- **Downstream Call Protection**: Every internal inter-service call (`getUserProfile`, `getPost`, `getFollowing`) executes through a circuit breaker with a 3,000ms timeout and a 50% error threshold.
- **Fail-Fast & Fallback**: If the Auth service crashes, calls fail-fast in 0ms without hanging the caller. `getUserProfile` returns the last cached Redis profile or a fallback `{ id, name: "Unknown User", isFallback: true }`.
- **Automatic Recovery**: After a 10-second cooldown, the breaker transitions to `HALF-OPEN` and sends a single probe request. If successful, it automatically resets to `CLOSED`.

---

## 🔭 Distributed Observability (OpenTelemetry + Jaeger)

Every request entering the API Gateway is tagged with a unique `X-Request-ID` and an OpenTelemetry span context propagated across all HTTP and event-bus hops.

- **Auto-Instrumentation**: `@opentelemetry/auto-instrumentations-node` traces HTTP requests, Express routes, MongoDB queries, and Redis commands without manual code pollution.
- **Trace Visualization**: Open `http://localhost:16686` in your browser to view waterfall timelines of inter-service calls, database latencies, and error stack traces.
- **Prometheus Metrics**: High-resolution metrics exported on `/metrics` (process memory, event loop lag, HTTP request counts by status code).

---

## 🧪 Testing

The test suite runs with Node's native test runner (`node --test`), verifying resilience behaviors in isolation:

```bash
cd backend
npm test
```

### Covered Test Cases:
- `Circuit Breaker CLOSED`: Verifies healthy execution without latency penalty.
- `Circuit Breaker OPEN`: Verifies that consecutive simulated connection drops trigger fail-fast behavior.
- `Fallback Execution`: Verifies that cached fallbacks return cleanly when upstream endpoints fail.
- `RBAC Authorization`: Verifies that JWT tokens and role guards (admin vs author) correctly permit or block requests.

For the full case inventory (functional, security, resilience, performance, parity, accessibility, and compliance), environments, CI gates, exit criteria, and the phased execution plan, see **[`documentation/TEST_PLAN.md`](documentation/TEST_PLAN.md)**.

---

## 📂 Project Structure

```text
Zuvo/
├── backend/
│   ├── gateway/                 # API Gateway & Reverse Proxy
│   ├── services/
│   │   ├── auth/                # Identity & RBAC Service
│   │   ├── blog/                # Article Publishing Service
│   │   ├── chat/                # Real-Time Messaging Service
│   │   ├── feed/                # Feed Aggregation Service
│   │   ├── interactions/        # Social Counters & Following Graph
│   │   ├── media/               # File Uploads & FFmpeg Processing
│   │   ├── realtime/            # Socket.io Cluster Backbone
│   │   ├── search/              # Query & Filter Service
│   │   ├── worker/              # Redis Streams Background Worker & Admin Ops
│   │   └── ai-ml/               # FastAPI AI/ML & Qdrant Vector Service
│   ├── shared/                  # Reusable Infrastructure Kernel
│   │   ├── domain/              # Auth, RBAC, Data Validation, Audit, Models
│   │   └── infra/               # Circuit Breakers, OTel, Redis, Logger
│   ├── tests/                   # Automated Resilience, Safety & Unit Test Suite
│   ├── docker-compose.yml       # Local Microservices Infrastructure
│   └── docker-compose.prod.yml  # Full Production Stack (incl. AI/ML, Qdrant, Prometheus, Jaeger)
├── Web/                         # Next.js 14 Web Application (incl. /admin, /saved, For You)
├── MobileApp/ZuvoMobile/        # React Native (Expo) Mobile Client (feature parity + Admin Console)
├── documentation/               # API Reference, Deployment Guide, Architecture & Runbooks
└── .github/workflows/ci.yml     # Multi-Stage Automated CI Pipeline
```

---

## 📚 Documentation

- **[API Reference](documentation/API_REFERENCE.md)** — REST endpoints and payloads
- **[Real-time Events](documentation/REALTIME_EVENTS.md)** — WebSocket event catalog
- **[Backend Workflow](documentation/BACKEND_WORKFLOW.md)** — data flow and service logic
- **[Technology Stack](documentation/TECH_STACK.md)** — what/why/how for every technology
- **[Test Plan](documentation/TEST_PLAN.md)** — strategy, cases, CI gates, phased execution
- **[Deployment Guide](documentation/DEPLOYMENT_GUIDE.md)** — production deployment
- **[Runbooks](documentation/RUNBOOKS.md)** — DLQ, breakers, moderation, DB outages

---

## 📄 License
This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
