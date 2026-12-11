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

# Start MongoDB, Redis, Jaeger Tracing, and Gateway
docker compose -f backend/docker-compose.yml up -d

# Verify containers are healthy
docker compose -f backend/docker-compose.yml ps
```

### 3. Run Automated Tests
Verify circuit breakers, authentication, and service isolation contracts:
```bash
cd backend
npm test
```
*Result: 87 automated unit, security, and resilience tests across 17 suites.*

### 4. Interactive Endpoints
- **API Gateway & Swagger Docs**: [http://localhost:5000/api-docs](http://localhost:5000/api-docs)
- **Jaeger Distributed Tracing UI**: [http://localhost:16686](http://localhost:16686)
- **Prometheus Metrics**: [http://localhost:5000/metrics](http://localhost:5000/metrics) (and `:8000`–`:8010/metrics`; requires `Authorization: Bearer $METRICS_SECRET` when configured; alerts in `backend/prometheus-alerts.yml`)
- **Admin Control Center**: Web `/admin` (or `GET http://localhost:5000/admin/dlq`, `/admin/analytics`, `/admin/audit-logs` with admin JWT) & Mobile `Settings -> Admin Console`
- **Gateway Health Check**: [http://localhost:5000/health](http://localhost:5000/health)

---

## 🏗️ System Architecture

Zuvo is partitioned into **10 specialized microservices** (9 Node.js + 1 Python FastAPI AI/ML service) coordinated through an **API Gateway** and a shared infrastructure kernel (`@zuvo/shared`).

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

    BlogSvc & FeedSvc & SearchSvc & ChatSvc & WorkerSvc -->|Internal HTTP| AiMlSvc[AI/ML Service :8009]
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
10. **Worker Service (`services/worker`)**: Redis Streams consumer (`zuvo_tasks` / `zuvo_tasks:dlq`) for feed fan-out, notifications, search cache invalidation, AI enrichment, moderation, behaviour aggregation, GDPR scrubbing, and `/admin/*` ops APIs.
11. **AI/ML Service (`services/ai-ml`)**: Python FastAPI service backed by Qdrant for embeddings, semantic search, related posts, writing assist, TL;DR/Q&A, smart chat replies, feed ranking, auth fraud scoring, and text/media moderation.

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

## 📄 License
This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
