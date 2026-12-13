# Zuvo Real-time Events (WebSockets)

Zuvo uses Socket.io for real-time communication, handled by the `Real-time Service` (`:8004`) via `@socket.io/redis-adapter`.

## Connection
- **Endpoint**: `ws://localhost:5000` (Routed through API Gateway root `/socket.io`)
- **Authentication**: Verified JWT must be provided in `handshake.auth.token` or query param `token`. Sockets automatically join `user:{userId}`.

---

## Outbound Events (Client → Server)

### Baseline Chat Events *(Shipped)*
| Event | Payload | Description |
| :--- | :--- | :--- |
| `chat:join` | `"conversationId"` | Verify membership & join `room:{conversationId}` |
| `chat:leave` | `"conversationId"` | Leave `room:{conversationId}` |
| `chat:message` | `{ conversationId, content, attachments?, tempId? }` | Broadcast message to room and enqueue persistence via `zuvo_tasks` |
| `chat:typing` | `{ conversationId, isTyping }` | Broadcast typing status inside authorized room |

### Planned Super-App Events *(Phases 1–5)*
| Event | Phase | Payload | Description |
| :--- | :--- | :--- | :--- |
| `chat:reaction` | Phase 1 | `{ conversationId, messageId, emoji }` | Toggle emoji reaction on a persisted message |
| `chat:screenshot_alert` | Phase 2 | `{ conversationId }` | Notify ephemeral chat room participants of a screenshot capture |
| `call:initiate` | Phase 4 | `{ conversationId, callType: "audio" \| "video" }` | Ring eligible conversation participants after block validation |
| `call:accept` / `call:decline` / `call:end` | Phase 4 | `{ callId, conversationId }` | Signal call state changes and finalize `call_log` persistence |
| `stream:join` / `stream:leave` | Phase 4 | `{ streamId }` | Join/leave `stream:{streamId}` room and update Redis live viewer count |
| `stream:comment` / `stream:heart` | Phase 4 | `{ streamId, content? }` | Broadcast live broadcast overlay comments and rate-limited reactions |
| `stream:cohost_request` | Phase 4 | `{ streamId }` | Audience member requests LiveKit stage/co-host publish elevation |

---

## Inbound Events (Server → Client)

| Event | Payload | Status | Description |
| :--- | :--- | :--- | :--- |
| `notification` | `{ userId, type, notificationType, content, targetId, actor }` | Shipped | Real-time notification payload to `user:{userId}` |
| `notification_count` | `{ count, unreadCount }` | Shipped | Authoritative unread counter sync |
| `chat:message` | `{ _id, conversationId, sender, content, attachments, createdAt }` | Shipped | Incoming message broadcast to `room:{conversationId}` |
| `chat:typing` | `{ conversationId, userId, isTyping }` | Shipped | Typing indicator update |
| `chat:theme_updated` | `{ conversationId, theme, updatedBy }` | Phase 1 | Live per-chat theme/wallpaper change broadcast |
| `chat:reaction` | `{ conversationId, messageId, emoji, userId, action }` | Phase 1 | Real-time message reaction sync |
| `chat:screenshot_alert` | `{ conversationId, userId, at }` | Phase 2 | Ephemeral screenshot warning banner |
| `call:incoming` / `call:state` | `{ callId, conversationId, caller, callType, status }` | Phase 4 | Incoming ring and active call status updates |
| `stream:viewer_count` / `stream:comment` / `stream:ended` | `{ streamId, count?, comment?, vodPostId? }` | Phase 4 | Live stream HUD updates |
| `error` | `{ message }` | Shipped | Authz or validation failure notification |

---

## Internal Redis Pub/Sub Channels
- **`notifications`**: Emitted by Worker → `realtime-service` delivers `notification` + `notification_count` to `user:{userId}`.
- **`chat_messages`**: Emitted by `chat-service` (HTTP sends / offers / theme system events) → `realtime-service` broadcasts to `room:{conversationId}`.
- **`stream_events`** *(Phase 4)*: Emitted by `live-service` webhooks/state updates → `realtime-service` broadcasts to `stream:{streamId}` or `user:{userId}`.
