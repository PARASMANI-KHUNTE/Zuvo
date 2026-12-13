# Zuvo API Reference 🚀

This document provides a comprehensive overview of the RESTful APIs exposed by the Zuvo microservices ecosystem, including request payloads and response structures.

## Base URL
All API requests are routed through the API Gateway:
`http://localhost:5000/api/v1`

## Response Format
Most endpoints return a standard JSON response:
```json
{
  "success": true,
  "data": { ... }, // Optional
  "message": "Success message" // Optional
}
```
---

## 📱 Feed Service
Personalized timeline aggregation.

### 1. Get Feed
`GET /feed?page=1&limit=20` (Auth Required)
- **Response (200)**: `{ "success": true, "data": [{ ...post }] }`

---

## 💬 Chat Service
Messaging and conversation management.

### 1. Get Conversations
`GET /chat/conversations?page=1&limit=20` (Auth Required)
- **Response (200)**:
  ```json
  {
    "success": true,
    "data": [{
      "id": "...",
      "participants": [{ "id": "...", "name": "...", "username": "...", "avatar": "..." }],
      "lastMessage": { ... },
      "isGroup": false,
      "updatedAt": "..."
    }]
  }
  ```

### 2. Get Messages
`GET /chat/messages/:conversationId?page=1&limit=50` (Auth Required)
- **Response (200)**:
  ```json
  {
    "success": true,
    "total": 120,
    "data": [{ "id": "...", "sender": { ...profile }, "content": "...", "createdAt": "..." }]
  }
  ```

### 3. Send Message
`POST /chat/message` (Auth Required)
- **Body**: `{ "conversationId": "...", "recipientId": "...", "content": "...", "attachments": [] }`
- **Response (201)**: `{ "success": true, "data": { ...message } }`

### 4. Create Group
`POST /chat/groups` (Auth Required)
- **Body**: `{ "name": "My Team", "participants": ["userId1", "userId2"] }`
- **Response (201)**: `{ "success": true, "data": { ...conversation } }`

---

## 🔐 Auth Service
Identity and profile management.

### 1. Register User
`POST /auth/register`
- **Body**:
  ```json
  {
    "name": "John Doe",
    "email": "john@example.com",
    "username": "johndoe",
    "password": "your_password_here"
  }
  ```
- **Response (201)**: `{ "success": true, "message": "Check your email for verification link." }`

### 2. Login
`POST /auth/login`
- **Body**: `{ "email": "john@example.com", "password": "your_password_here" }`
- **Response (200)**:
  ```json
  {
    "success": true,
    "accessToken": "ACCESS_TOKEN_HERE",
    "user": { "id": "...", "name": "...", "username": "...", "email": "...", "role": "user" }
  }
  ```
- **Note**: Sets a `refreshToken` as an `httpOnly` secure cookie.

### 3. Update Profile
`PUT /auth/profile` (Auth Required)
- **Body**: `{ "name": "...", "bio": "...", "location": "...", "website": "...", "avatar": "...", "banner": "..." }`
- **Response (200)**: `{ "success": true, "data": { ...updatedUser } }`

---

## 📝 Blog Service
Content creation and management.

### 1. Create Post
`POST /blogs` (Auth Required)
- **Body**:
  ```json
  {
    "title": "Post Title",
    "content": "Post Content",
    "tags": ["tech", "ai"],
    "media": [
      { "url": "...", "type": "image", "publicId": "..." },
      { "url": "...", "type": "video", "publicId": "..." }
    ],
    "image": "legacy_image_url" // Optional fallback
  }
  ```
- **Response (201)**: `{ "success": true, "data": { ...post } }`

### 2. Get Posts
`GET /blogs?page=1&limit=10`
- **Response (200)**:
  ```json
  {
    "success": true,
    "count": 10,
    "total": 100,
    "page": 1,
    "pages": 10,
    "data": [{ ...post, author: { name, username, avatar } }]
  }
  ```

---

## ❤️ Interactions Service
Social engagement.

### 1. Toggle Like
`POST /interactions/like` (Auth Required)
- **Body**: `{ "postId": "...", "action": "like" }` // action: 'like' or 'dislike'
- **Response (200)**:
  ```json
  {
    "success": true,
    "data": { "likes": 42, "dislikes": 5 }
  }
  ```

### 2. Add Comment
`POST /interactions/comments` (Auth Required)
- **Body**: `{ "postId": "...", "content": "...", "parentCommentId": "..." }`
- **Response (201)**: `{ "success": true, "data": { ...comment } }`

---

## 🔍 Search Service
Discovery and trending.

### 1. Search
`GET /search?q=query&type=all&limit=10`
- **Types**: `posts`, `users`, `all`
- **Response (200)**:
  ```json
  {
    "success": true,
    "data": {
      "posts": [{ ... }],
      "users": [{ ... }]
    }
  }
  ```

### 2. Trending
`GET /search/trending`
- **Response (200)**: `{ "success": true, "data": [{ "id": "...", "tag": "...", "title": "...", "postsCount": 10 }] }`

---

## 🖼️ Media Service
File uploads.

### 1. Upload File
`POST /media/upload` (Auth Required)
- **Body**: `FormData` with a field named `file`.
- **Response (200)**:
  ```json
  {
    "success": true,
    "data": {
      "url": "https://...",
      "publicId": "zuvo/...",
      "resourceType": "image"
    }
  }
  ```

---

## 🧠 Personalized Feed, AI/ML & Telemetry
- `GET /feed/for-you?page=1&limit=10` (Auth Required): Personalized feed ranked by `ai-ml` using user interest tags, author affinity, dwell time, and admin feed weights.
- `POST /events/batch` (Auth Required): Batched behaviour telemetry (`view`, `dwell`, `like`, `save`, `share`, `comment`, `hide`).
- `POST /blogs/ai/assist` (Auth Required): Writing assistant (`rewrite`, `titles`, `tags`).
- `POST /blogs/:id/ai/summarize` (Public): Generates or returns cached TL;DR summary.
- `POST /blogs/:id/ai/qa` (Public): Question answering over article content.
- `GET /blogs/:id/related` (Public): Semantic related posts via Qdrant.
- `POST /chat/ai/replies` (Auth Required): Smart reply chips for recent chat messages.

---

## 🛡️ User Safety & Moderation
- `POST /interactions/block` (Auth Required): Toggle block on `targetUserId`.
- `POST /interactions/mute` (Auth Required): Toggle mute on `targetUserId`.
- `GET /interactions/blocked` (Auth Required): List blocked and muted accounts.
- `POST /interactions/report` (Auth Required): Submit safety report (`post`, `comment`, `user`).
- `PUT /interactions/comments/:commentId` & `DELETE /interactions/comments/:commentId` (Auth Required): Edit or soft-delete own comment.

---

## 🛠️ Admin Control Center (`role: admin`)
- `GET /auth/admin/users`, `PATCH /auth/admin/users/:id/status`, `PATCH /auth/admin/users/:id/role`
- `GET /blogs/moderation/queue`, `PATCH /blogs/moderation/:id`
- `GET /interactions/admin/reports`, `PATCH /interactions/admin/reports/:id`
- `GET /feed/admin/config`, `PUT /feed/admin/config`
- Gateway root `/admin/*` (proxied to worker):
  - `GET /admin/analytics`
  - `GET /admin/audit-logs`
  - `GET /admin/dlq`, `POST /admin/dlq/replay`, `DELETE /admin/dlq/purge`


---

## ⚙️ Workspace Modules, Presets & Theme Engine *(Phase 1 Contracts)*
- `GET /api/v1/auth/workspace` *(Auth)* — Returns `workspaceConfig`, `savedPresets[]`, and canonical `MODULE_MANIFEST`.
- `PUT /api/v1/auth/workspace` *(Auth)* — Updates active `enabledModules[]`, `pinnedNav[]`, `homeWidgets`, `activePresetId`, and `onboardingCompletedModules`; invalidates Redis `user:workspace:{id}`.
- `POST /api/v1/auth/presets` *(Auth)* — Creates and saves a named custom preset (`{ name, enabledModules, pinnedNav, homeWidgets, linkedThemePresetId }`).
- `PUT /api/v1/auth/presets/:presetId` & `DELETE /api/v1/auth/presets/:presetId` *(Auth)* — Renames, updates, or deletes a custom preset.
- `PUT /api/v1/auth/theme` *(Auth)* — Updates `uiPreferences.theme` (`presetId`, `mode`, `accentHex`, `density`, `radius`, `fontScale`).
- `PUT /api/v1/chat/conversations/:conversationId/theme` *(Auth)* — Updates `Conversation.theme` (`presetId`, `wallpaperUrl`, bubble overrides, `quickReactionEmoji`) and emits `chat:theme_updated`.
- `POST /api/v1/chat/messages/:messageId/react` *(Auth)* — Toggles an emoji reaction and broadcasts `chat:reaction`.

## 📖 Microblogs, Polls, Stories & Notes *(Phase 2 Contracts)*
- `POST /api/v1/blogs` *(Auth)* — Extended with `postType` (`article | micro | thread | poll | repost`), optional `title` when non-article, `threadParentId`, `quotedPostId`, and `poll`.
- `POST /api/v1/blogs/:id/vote` *(Auth)* — Records an atomic Redis poll vote (`PollVote` unique per user/post).
- `POST /api/v1/blogs/:id/repost` *(Auth)* — Reposts or creates a Quote Post.
- `GET /api/v1/blogs/:id/thread` *(Optional Auth)* — Fetches ordered thread posts by `threadRootId`.
- `GET /api/v1/blogs/:id/insights` *(Auth — Author Only)* — Returns impressions, avg dwell time, saves, and shares.
- `POST /api/v1/stories`, `GET /api/v1/stories/feed`, `POST /api/v1/stories/:id/view`, `DELETE /api/v1/stories/:id` *(Auth)* — 24h TTL stories & ring status.
- `POST/GET/DELETE /api/v1/stories/highlights` *(Auth)* — Curated permanent Story Highlights.
- `GET/POST/DELETE /api/v1/chat/notes` *(Auth)* — 24h DM Inbox 60-character status notes.

## 🏢 Organizations, Team RBAC, Jobs & Communities *(Phase 3 — `:8012`)*
- `POST /api/v1/orgs`, `GET /api/v1/orgs/:slug`, `PUT /api/v1/orgs/:orgId` *(Contextual `OWNER|ADMIN`)* — Organization profile CRUD.
- `GET/POST /api/v1/orgs/:orgId/members`, `PATCH/DELETE /api/v1/orgs/:orgId/members/:userId` *(Contextual `OWNER|ADMIN`)* — Team role assignments (`OWNER`, `ADMIN`, `CONTENT_EDITOR`, `MODERATOR`, `RECRUITER`, `MARKETPLACE_MANAGER`, `ANALYST`).
- `GET/POST /api/v1/jobs`, `POST /api/v1/jobs/:jobId/apply` *(Auth / `RECRUITER`)* — Organization job listings & IC Easy-Apply.
- `POST /api/v1/communities`, `GET /api/v1/communities/:slug`, `POST /api/v1/communities/:slug/join` *(Auth)* — Community spaces.
- `PUT /api/v1/communities/:id/rules`, `PUT /api/v1/communities/:id/automod`, `POST /api/v1/communities/:id/mod-action` *(`OWNER|MODERATOR`)* — Rules engine, AI toxicity threshold, pin/remove/mute/ban actions.
- `POST /api/v1/interactions/endorse` & `POST /api/v1/interactions/recommendations` *(Auth)* — IC skill endorsements & recommendations.

## 📞 Voice/Video Calling & Live Streaming *(Phase 4 — `:8011`)*
- `POST /api/v1/calls/initiate` & `POST /api/v1/calls/:callId/token` *(Auth)* — Verifies membership & block status, creates `CallSession`, returns scoped LiveKit token.
- `POST /api/v1/streams`, `GET /api/v1/streams/live`, `GET /api/v1/streams/:id`, `POST /api/v1/streams/:id/token`, `POST /api/v1/streams/:id/end` *(Auth)* — Live broadcast & Audio Space room lifecycle, HLS playback metadata, and co-host token upgrades.
- `POST /api/v1/streams/webhooks/livekit` *(Signed LiveKit Webhook)* — Handles `egress_ended` to enqueue VOD archival via Worker.

## 🛒 Hyperlocal Marketplace *(Phase 5 — `:8009`)*
- `POST /api/v1/marketplace/listings`, `GET /api/v1/marketplace/listings`, `GET /api/v1/marketplace/listings/:id`, `PATCH /api/v1/marketplace/listings/:id` *(Auth)* — `sell | rent | service` listings with dynamic category attributes and `2dsphere` `[lng, lat]` + `radiusKm` filtering.
- `GET /api/v1/marketplace/search?q=...&lat=...&lng=...&radiusKm=...` *(Optional Auth)* — Hybrid geo + Qdrant semantic search.
- `POST /api/v1/marketplace/listings/:id/offer` & `PATCH /api/v1/marketplace/offers/:messageId` *(Auth)* — In-chat Offer / Rental Booking negotiation cards.
- `POST /api/v1/marketplace/reviews` *(Auth)* — Deal-verified mutual buyer/seller reviews.
