# Facebook Messenger Webhook trong TanStack Start - Research Report

**Date:** 2026-06-28
**Type:** Technical Research
**Researcher:** Agent Researcher
**Status:** DONE

---

## Executive Summary

**Feasibility:** YES - TanStack Start fully hỗ trợ raw HTTP webhook endpoints qua **Server Routes** (không phải Server Functions).

**Khả thi:** Có thể expose `/webhook/facebook-messenger` với GET + POST handlers, return 200 nhanh, process async trong Node/nitro runtime.

**Gotchas:**

- Fire-and-forget pattern cần handle cẩn thận để tránh unhandled rejections
- Nitro preset `node-server` đã config đúng
- Dokku deployment cần Let's Encrypt cho HTTPS (Facebook bắt buộc)

---

## 1. TanStack Start Server Routes API

### 1.1 Có hỗ trợ raw HTTP endpoint không?

**YES** - TanStack Start có **Server Routes**, được thiết kế riêng cho:

- Webhooks (external services gọi vào)
- Public API endpoints
- File upload/download
- Third-party integrations

Đây KHÔNG PHẢI `createServerFn` (Server Functions), mà là `createFileRoute` với `server.handlers` property.

### 1.2 Cú pháp chính xác (phiên bản @tanstack/react-start@^1.168.26)

```typescript
// src/routes/webhook/facebook-messenger.ts
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/webhook/facebook-messenger")({
  server: {
    handlers: {
      // GET handler cho webhook verification
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const params = new URLSearchParams(url.search);

        const mode = params.get("hub.mode");
        const token = params.get("hub.verify_token");
        const challenge = params.get("hub.challenge");

        // Verify token từ env var
        if (mode === "subscribe" && token === process.env.FB_VERIFY_TOKEN) {
          return new Response(challenge, {
            status: 200,
            headers: { "content-type": "text/plain" },
          });
        }

        return new Response("Forbidden", { status: 403 });
      },

      // POST handler cho nhận message events
      POST: async ({ request }) => {
        const body = await request.json();

        // FIRE-AND-FORGET PATTERN
        // Ack ngay lập tức với 200
        // Process async bên dưới (không await)
        processFacebookMessage(body).catch((err) => {
          console.error("Webhook processing error:", err);
        });

        return Response.json({ received: true });
      },
    },
  },
});
```

**Importance:**

- File path: `src/routes/webhook/facebook-messenger.ts` → Route: `/webhook/facebook-messenger`
- `server.handlers` object với GET/POST keys
- Request object standard Web API Request
- Return Response object (hoặc Response.json)

### 1.3 Server Routes vs Server Functions

| Feature           | Server Routes                                | Server Functions (`createServerFn`) |
| ----------------- | -------------------------------------------- | ----------------------------------- |
| Use case          | Public APIs, webhooks, external integrations | Internal RPC, called from app       |
| Origin validation | None (public)                                | CSRF protected (same-origin)        |
| HTTP methods      | GET, POST, PUT, DELETE, etc                  | GET or POST only                    |
| File location     | `src/routes/` file-based                     | `src/lib/` or `src/server/`         |
| Best for          | **Facebook webhooks**                        | Internal queries/mutations          |

**Source:** [TanStack Start Server Routes Docs](https://tanstack.com/start/latest/docs/framework/react/guide/server-routes)

---

## 2. Repo Configuration Analysis

### 2.1 Current Setup

**app.config.ts findings:**

```typescript
// Đã config nitro preset: node-server ✓
nitro: {
  preset: "node-server", // Xuất .output/server/index.mjs cho Dokku
  routeRules: { ... } // Security headers đã có
}
```

**Confirmed:**

- Nitro preset `node-server` → Deploy được trên Dokku
- TanStack Router file-based routes trong `src/routes/`
- Version: `@tanstack/react-router@^1.170.16`, `@tanstack/react-start@^1.168.26`

### 2.2 Existing Patterns

Đã có `createServerFn` examples trong `src/lib/*.functions.ts`:

- `healthCheck()` trong `src/lib/health.functions.ts`
- Auth functions trong `src/lib/auth.functions.ts`

Nhưng **Server Routes chưa có** → Đây sẽ là first server route implementation.

---

## 3. Webhook Processing Pattern

### 3.1 Fire-and-Forget Implementation

**Problem:** Facebook webhook timeout nếu handler không return 200 nhanh (~3-5 giây).

**Solution:** Ack 200 ngay, process async background.

```typescript
// async processing function (không block response)
async function processFacebookMessage(payload: any) {
  try {
    // Parse message
    const messages = payload.entry?.[0]?.messaging;
    if (!messages) return;

    for (const event of messages) {
      const senderId = event.sender?.id;
      const messageText = event.message?.text;

      if (!senderId || !messageText) continue;

      // TODO: Xử lý business logic
      // - Lưu vào DB
      // - Gửi reply
      // - Trigger automation
      console.log(`Message from ${senderId}: ${messageText}`);
    }
  } catch (err) {
    console.error("Failed to process webhook:", err);
    // KHÔNG throw - đã catch bên POST handler
  }
}

// Trong POST handler
POST: async ({ request }) => {
  const body = await request.json();

  // Fire-and-forget: không await
  processFacebookMessage(body).catch((err) => {
    console.error("Webhook processing error:", err);
  });

  // Return 200 NGAY LẬP TỨC
  return Response.json({ received: true }, { status: 200 });
};
```

**Important Notes:**

- **CRITICAL:** phải `.catch()` promise → tránh unhandled rejection crash Node
- Không dùng `await` trước `processFacebookMessage()`
- Process function có thể chạy vài giây/dakika → không block response
- Nếu process crash → không ảnh hưởng webhook acknowledgment

### 3.2 Pattern Alternatives

Nếu cần reliability hơn:

1. **Job Queue:** BullMQ với Redis
   - Push message vào queue ngay
   - Worker process riêng
   - Retry logic, dead-letter queue

2. **Webhook Re-delivery:** Facebook sẽ resend nếu không nhận 200
   - Cho 3 lần retry
   - Exponential backoff
   - Sau đó skip message đó

3. **Database First Pattern:**
   - Save raw payload vào DB NGAY (trước fire-and-forget)
   - Background job process từ DB
   - Mất data ít hơn (có rollback)

**Recommendation:** Start với fire-and-forget + .catch() → upgrade to job queue khi scale.

---

## 4. Facebook Webhook Verification

### 4.1 GET Handler Verification

Facebook gửi GET request với query params:

```
GET /webhook/facebook-messenger?hub.mode=subscribe&hub.verify_token=YOUR_TOKEN&hub.challenge=115820144
```

**Implementation:**

```typescript
GET: async ({ request }) => {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  // Environment variable từ .env hoặc Dokku config
  const VERIFY_TOKEN = process.env.FB_VERIFY_TOKEN;

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    // CRITICAL: return challenge as plain text, status 200
    return new Response(challenge, {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  return new Response("Forbidden", { status: 403 });
};
```

**Gotchas:**

- `hub.challenge` phải return **exact string**, không JSON
- Content-Type `text/plain` (not JSON)
- Verify token phải set trong Facebook Developer Dashboard
- **HTTPS bắt buộc** ở production

### 4.2 Environment Variables

```bash
# .env (local development)
FB_VERIFY_TOKEN=your_random_secret_token_12345
FB_APP_SECRET=your_app_secret
FB_PAGE_ACCESS_TOKEN=EAAxxxxx

# Dokku deployment
dokku config:set withly-crm FB_VERIFY_TOKEN=xxx
dokku config:set withly-crm FB_APP_SECRET=xxx
dokku config:set withly-crm FB_PAGE_ACCESS_TOKEN=xxx
```

**NEVER commit tokens to git** → use `.env` locally + Dokku config vars in production.

---

## 5. Dokku Deployment Considerations

### 5.1 HTTPS (Let's Encrypt)

**Facebook requirement:** Webhook URL phải HTTPS.

**Setup:**

```bash
# Install letsencrypt plugin trên Dokku
dokku plugin:install https://github.com/dokku/dokku-letsencrypt.git

# Enable cho app
dokku letsencrypt:enable withly-crm

# Auto-renew (cron job)
dokku letsencrypt:auto-renew withly-crm
```

**Gotchas:**

- Let's Encrypt rate limit: 5 fails/week, monitor logs
- Cần domain trỏ về server IP trước
- `dokku letsencrypt:enable` fail nếu DNS chưa propagate

**Sources:**

- [Dokku Let's Encrypt Community](https://community.letsencrypt.org/t/using-letsencrypt-with-dokku/2631)
- [Your own PaaS with Dokku and Let's Encrypt](https://blog.ragnarson.com/2017-03-28-your-own-free-paas-with-dokku-and-letsencrypt/)

### 5.2 Cold Start Performance

**Problem:** Dokku cold start nếu app idle → Facebook webhook timeout.

**Solutions:**

1. **Keep-alive script:** Cron job hit `/health` mỗi 5 phút

   ```bash
   # Crontab trên server
   */5 * * * * curl https://your-app.com/health
   ```

2. **Dokku proxy buffering:**

   ```bash
   # Disable proxy buffering để pass timeout
   dokku nginx:set withly-crm x-buffering off
   ```

3. **Healthcheck endpoint:** Đã có `/health` route → dùng cho monitoring

**Recommendation:** Start với keep-alive cron → monitor response times.

### 5.3 Path Routing

**Current app.config.ts:**

- Nitro preset `node-server` → `.output/server/index.mjs` ← Dokku start command đúng

**Build process:**

```bash
npm run build  # → .output/server/index.mjs
dokku deploy  # → node .output/server/index.mjs
```

**Webhook URL:** `https://your-app.com/webhook/facebook-messenger`

**Confirmed:** File-based routing trong `src/routes/` sẽ map đúng với Nitro server.

---

## 6. Code Example - Complete Implementation

### File: `src/routes/webhook/facebook-messenger.ts`

```typescript
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/webhook/facebook-messenger")({
  server: {
    handlers: {
      // GET: Facebook webhook verification
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const mode = url.searchParams.get("hub.mode");
        const token = url.searchParams.get("hub.verify_token");
        const challenge = url.searchParams.get("hub.challenge");
        const VERIFY_TOKEN = process.env.FB_VERIFY_TOKEN;

        console.log("[Webhook] Verification request:", {
          mode,
          token: token?.slice(0, 10) + "...",
        });

        if (mode === "subscribe" && token === VERIFY_TOKEN) {
          console.log("[Webhook] Verification successful");
          return new Response(challenge, {
            status: 200,
            headers: { "content-type": "text/plain; charset=utf-8" },
          });
        }

        console.log("[Webhook] Verification failed:", { mode, token });
        return new Response("Forbidden", { status: 403 });
      },

      // POST: Facebook message events
      POST: async ({ request }) => {
        try {
          const body = await request.json();
          console.log("[Webhook] Received event:", JSON.stringify(body).slice(0, 500));

          // FIRE-AND-FORGET: Process async, return 200 immediately
          processWebhookPayload(body).catch((err) => {
            console.error("[Webhook] Processing error:", err);
          });

          return Response.json({ received: true }, { status: 200 });
        } catch (err) {
          console.error("[Webhook] Request parsing error:", err);
          return new Response("Invalid JSON", { status: 400 });
        }
      },
    },
  },
});

// Async processing function - runs in background
async function processWebhookPayload(payload: any) {
  try {
    const entries = payload.entry;
    if (!entries || entries.length === 0) {
      console.log("[Webhook] No entries in payload");
      return;
    }

    const messaging = entries[0].messaging;
    if (!messaging || messaging.length === 0) {
      console.log("[Webhook] No messaging events");
      return;
    }

    for (const event of messaging) {
      const senderId = event.sender?.id;
      const recipientId = event.recipient?.id;
      const message = event.message;

      if (!senderId || !message) continue;

      const messageText = message.text;
      const messageId = message.mid;

      console.log(`[Webhook] Message from ${senderId}: ${messageText}`);

      // TODO: Implement business logic
      // - Save message to database
      // - Check if existing customer
      // - Send auto-reply if needed
      // - Trigger workflows

      // Example: Save to Prisma
      // await prisma.facebookMessage.create({
      //   data: { senderId, messageText, messageId }
      // })
    }

    console.log("[Webhook] Processing complete");
  } catch (err) {
    console.error("[Webhook] Processing failed:", err);
    // DO NOT throw - caught by outer .catch()
  }
}
```

### Environment Variables

```bash
# .env (add this)
FB_VERIFY_TOKEN=your_secure_random_token_here_12345
FB_APP_SECRET=your_facebook_app_secret
FB_PAGE_ACCESS_TOKEN=EAAxxxxxxxx
```

### Testing Webhook Locally

```bash
# Install ngrok để expose local server
npm install -g ngrok

# Start dev server
npm run dev

# Terminal 2: Start ngrok
ngrok http 5173

# Copy HTTPS URL từ ngrok
# https://abc123.ngrok.io/webhook/facebook-messenger

# Setup webhook trong Facebook Developer Dashboard:
# - Callback URL: https://abc123.ngrok.io/webhook/facebook-messenger
# - Verify Token: (giống FB_VERIFY_TOKEN trong .env)
# - Subscription: messages, messaging_postbacks
```

---

## 7. Trade-offs & Alternatives

### 7.1 Fire-and-Forget vs Job Queue

| Approach               | Pros                               | Cons                             | Use Case                 |
| ---------------------- | ---------------------------------- | -------------------------------- | ------------------------ |
| **Fire-and-forget**    | Simple, fast, no dependencies      | Lost messages if crash, no retry | MVP, low traffic         |
| **Job Queue (BullMQ)** | Retry logic, dead-letter, scalable | Complex, need Redis              | Production, high traffic |
| **Database First**     | Reliable, replayable               | Slower, need migration           | Critical business logic  |

**Recommendation:**

- Phase 1: Fire-and-forget (bắt đầu nhanh)
- Phase 2: Upgrade to BullMQ khi >1000 webhooks/ngày

### 7.2 Server Routes vs Dedicated Webhook Service

| Option                           | Complexity               | Control | Scaling           |
| -------------------------------- | ------------------------ | ------- | ----------------- |
| **TanStack Start Server Routes** | Low (trong app hiện tại) | Medium  | Scale app toàn bộ |
| **Dedicated webhook service**    | High (separate app)      | High    | Scale riêng       |

**Recommendation:** Start với Server Routes → extract nếu webhook load ảnh hưởng main app.

---

## 8. Unresolved Questions

1. **Message volume:** Facebook có rate limit không? Tầm bao nhiêu messages/giờ là threshold cần job queue?
2. **Idempotency:** Facebook có resend duplicate events không? Cần dedupe logic?
3. **Webhook signature:** Facebook X-Hub-Signature verification có cần implement không? (security best practice)
4. **Error handling:** Nếu processWebhookPayload fail → message lost acceptable không, hay cần retry mechanism?
5. **Monitoring:** Cần alert nếu webhook processing fail liên tục? (Prometheus/Grafana integration)

---

## 9. Implementation Checklist

- [ ] Create `src/routes/webhook/facebook-messenger.ts` with GET + POST handlers
- [ ] Add `FB_VERIFY_TOKEN`, `FB_APP_SECRET`, `FB_PAGE_ACCESS_TOKEN` to `.env`
- [ ] Setup Dokku Let's Encrypt for HTTPS
- [ ] Test webhook verification (GET) with Facebook Developer Dashboard
- [ ] Test webhook events (POST) with test message from Facebook Page
- [ ] Implement `processWebhookPayload()` with actual business logic (DB save, etc)
- [ ] Add logging (structured JSON) cho monitoring
- [ ] Setup health check monitoring để track cold starts
- [ ] Document webhook URL & tokens in project secrets manager

---

## 10. Sources

- [TanStack Start Server Routes Documentation](https://tanstack.com/start/latest/docs/framework/react/guide/server-routes)
- [TanStack Start Server Functions Documentation](https://tanstack.com/start/latest/docs/framework/react/guide/server-functions)
- [Facebook Messenger Webhooks - Meta for Developers](https://developers.facebook.com/documentation/business-messaging/messenger-platform/webhooks)
- [Complete Webhook Verification Guide (Meta/WhatsApp/Instagram)](https://medium.com/@md.abir1203/the-complete-webhook-verification-guide-meta-whatsapp-instagram-2c8ab7b955ea)
- [Stack Overflow: Fire and Forget Promises in Node.js](https://stackoverflow.com/questions/32384449/can-i-fire-and-forget-a-promise-in-nodejs-es7)
- [Nitro Server Entry Documentation](https://nitro.build/docs/server-entry)
- [Dokku Let's Encrypt Community Discussion](https://community.letsencrypt.org/t/using-letsencrypt-with-dokku/2631)
- [Webhook Handling in Node.js - CoreUI](https://coreui.io/blog/webhook-handling-in-node-js/)
- [MDN: URLSearchParams Documentation](https://developer.mozilla.org/en-US/docs/Web/API/URLSearchParams)

---

## Appendix: A. Alternative Implementation (Nitro-style)

Nếu cần MORE control (thêm middleware, custom error handling), có thể dùng Nitro-style trực tiếp:

```typescript
// src/routes/webhook/facebook-messenger.ts
import { createFileRoute } from "@tanstack/react-router";
import { eventHandler } from "h3";

export const Route = createFileRoute("/webhook/facebook-messenger")({
  server: {
    handlers: {
      GET: eventHandler(async (event) => {
        const query = getQuery(event);
        // ... same logic
      }),
      POST: eventHandler(async (event) => {
        const body = await readBody(event);
        // ... same logic
      }),
    },
  },
});
```

**Note:** `eventHandler` từ `h3` (Nitro underlying framework) → Lower-level access, but `createFileRoute` approach recommended for consistency.
