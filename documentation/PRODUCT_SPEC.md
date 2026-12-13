# Zuvo Product Specification

Zuvo is a distributed, composable super-app combining capabilities from **Snapchat, Instagram, X (Twitter), LinkedIn, and OLX** across **Web (Next.js)** and **Mobile (Expo / React Native)**—engineered around a modular enable/disable workspace so every user controls exactly what appears on their screen.

---

## Design & Personalization Philosophy
- **Monochrome Baseline & Dual-Layer Themes**: Ships with the shared **dark monochrome zinc** design system (`#09090B` / `#111113` / `#FFFFFF`), evolving via reactive **App-Wide Themes** (*Noir, OLED Pitch, Daylight Clean, Nord Slate, Midnight Emerald, Custom Accents* with WCAG AA contrast) and **Per-Chat Themes** (synced wallpapers, bubble palettes, and quick reactions).
- **Composable Zero-Bloat UX**: Users are never forced to see every vertical. During **Onboarding (`auth/onboarding`)** and anytime inside **Profile / Settings**, users enable/disable modules individually (e.g., *Feed + Explore + Chat* without *Shorts* or *Marketplace*), select curated presets (*Minimal, Standard, Insta, Snapchat, X, Business, Marketplace, Everything*), or **create, save, rename, switch, and delete custom presets**.
- **Snappy Optimistic Interactions**: Instant local state updates backed by Redis counters, Socket.io broadcasts, and circuit-breaker fallbacks.

---

## Feature Domains (Baseline & Super-App Roadmap)

### 1. User Onboarding, Identity & Modular Workspaces
- **Multi-method Auth**: Email/Password + Google OAuth, email verification, OTP password reset with brute-force throttling, JWT access + rotating HttpOnly/SecureStore refresh tokens.
- **Modular Onboarding & Presets *(Phase 1)***: Module toggles (`feed`, `explore`, `stories`, `shorts`, `live`, `chat`, `calls`, `voice_notes`, `communities`, `marketplace`, `jobs`, `ic_profile`, `business_tools`, `notes`, `ai_companion`), curated presets, and user-managed `savedPresets`.

### 2. Multi-Mode Profiling & RBAC
- **Personal / Creator Profiles *(Shipped + Enhanced)***: Name, handle, avatar, banner, bio, location, website, follow/requests, saved/liked/draft tabs.
- **Individual Contributor (IC) Profiles *(Phase 3)***: Optional headline, `Open to Work / Freelancing / Hiring` status, structured experience/education, verified skills + endorsements, portfolio items, and resume PDF attachment.
- **Business / Organization Pages *(Phase 3)***: Dedicated company pages with Admin-assigned team roles (`OWNER`, `ADMIN`, `CONTENT_EDITOR`, `MODERATOR`, `RECRUITER`, `MARKETPLACE_MANAGER`, `ANALYST`), `"Act As Organization"` publishing context switcher, and Easy-Apply Jobs.
- **Community Spaces *(Phase 3)***: Topic/group communities with structured **Rules Engines**, member flairs, pinned posts, inline **Moderator Shield** actions citing `ruleId`, and customizable AI toxicity thresholds.

### 3. Content Ecosystem (Posts, Threads, Shorts, Stories & Live)
- **Long-Form Markdown & Microblogging *(Shipped + Phase 2)***: Rich Markdown articles, drafts, multi-media (`image`, `video`, `audio`, `document`), AI writing assist/TL;DR/Q&A, untitled X-style micro-posts, chained threads, reposts, quote posts, and Redis atomic polls.
- **Shorts / Reels *(Shipped)***: Vertical video feeds across Web and Mobile.
- **24h Stories & Highlights *(Phase 2)***: MongoDB TTL expiring slides (`24h`), seen/unseen rings, `Close Friends` privacy, profile Story Highlights, and inline DM Story Replies.
- **Interactive Live Streaming & Audio Spaces *(Phase 4)***: Low-latency WebRTC host + co-host rooms, HLS CDN viewer scaling, live chat/reactions, Audio Spaces stage controls, and VOD archival to Posts/Shorts.

### 4. Real-Time Communication & Calling (Zuvo Chat)
- **Messaging *(Shipped + Phase 1/2)***: 1:1 & group chats over Socket.io + REST fallback, typing indicators, unread badges, smart AI replies, per-chat themes & wallpapers, message emoji reactions, quote replies, voice notes, 24h Inbox Notes strip, view-once media, and disappearing timers.
- **Voice & Video Calling *(Phase 4)***: 1:1 and group audio/video calls powered by LiveKit SFU + Socket.io `call:*` signaling, incoming call alerts, and persisted `call_log` timeline items.

### 5. Hyperlocal Marketplace *(Phase 5)*
- **Sell, Rent & Services**: Structured listings with category attributes, rental periods (`hour`/`day`/`month`), MongoDB `2dsphere` radius discovery, and Qdrant natural-language semantic filtering.
- **In-Chat Deal Flow & Trust**: Interactive `"Make Offer"` / `"Request Booking"` message cards inside chat threads, Seller verification tiers, mutual verified deal reviews, and AI scam detection.

### 6. Search, Safety & Admin Operations *(Shipped)*
- **Hybrid Search**: Regex/text + Qdrant semantic search, trending topics, related posts, suggested creators.
- **User Safety & Ops**: Block, mute, hide post, report content/users, AI + human moderation queue, OpenTelemetry + Jaeger tracing, Prometheus metrics, behavior analytics, feed weight tuning, and DLQ replay/purge.

---

## Technical Expectations
- **Failure Isolation**: Inter-service calls wrapped in Opossum circuit breakers with Redis/static fallbacks.
- **Tenant & Privacy Isolation**: Fail-closed block enforcement and server-side contextual RBAC verification on every Organization and Community mutation.
- **Cross-Client Parity**: Identical workflows and synced preferences across Web (`Next.js`) and Mobile (`Expo`).
