# Zuvo Documentation 📚

Welcome to the official documentation for the Zuvo Microservices Ecosystem.

## 📂 Documentation Structure

- **[API Reference](./API_REFERENCE.md)**: Detailed information about all RESTful endpoints.
- **[Real-time Events](./REALTIME_EVENTS.md)**: WebSocket events and real-time communication details.
- **[Backend Workflow](./BACKEND_WORKFLOW.md)**: Architecture, data flow, and backend logic deep-dive.
- **[Product Specification](./PRODUCT_SPEC.md)**: Comprehensive guide to features, functions, and UX.
- **[Frontend Plan](./FRONTEND_PLAN.md)**: Detailed Next.js architecture and page-by-page breakdown.
- **[Deployment Guide](./DEPLOYMENT_GUIDE.md)**: Production deployment instructions for Frontend & Backend.
- **[Operational Runbooks](./RUNBOOKS.md)**: Incident response procedures for DLQ, circuit breakers, moderation, and DB outages.
- **[Progress Report](./PROGRESS_REPORT.md)**: Current status and summary of work completed so far.
- **[Test Plan](./TEST_PLAN.md)**: Full test strategy, case inventory, environments, CI gates, and phased execution plan.
- **[Technology Stack](./TECH_STACK.md)**: Every technology with what/why/how, service dependency matrix, configuration reference, flows, and tech debt.

## 🛠️ Infrastructure Overview
- **Gateway (Port 5000)**: Entry point for all services.
- **Auth (Port 8000)**: Identity management.
- **Blog (Port 8001)**: Content engine.
- **Interactions (Port 8002)**: Social features.
- **Media (Port 8003)**: Asset management.
- **Real-time (Port 8004)**: WebSocket server.
- **Feed (Port 8005)**: Timeline service.
- **Search (Port 8006)**: Discovery engine.
- **Chat (Port 8007)**: Messaging service.
- **AI/ML (Port 8008)**: FastAPI AI features, moderation, ranking & fraud detection (backed by Qdrant `:6333`).
- **Worker (Port 8010)**: Redis Streams background processing & `/admin/*` ops APIs.
