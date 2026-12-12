# Zalo Official Account API Research Report

**Date:** 2026-06-28  
**Context:** NoelFoods CRM customer-care bot pivot from Zalo Personal (zca-js) to Zalo OA  
**Stack:** Node worker, Gemini function-calling, Prisma/Postgres, 3-state user (GUEST→PAIRING→PAIRED via order code)

---

## 1. Webhook Model

### HTTP Endpoint

- **Method:** POST
- **Content-Type:** application/json
- **Endpoint:** Your registered webhook URL (must be HTTPS, domain verified via DNS TXT record)

### Signature Verification

```
Header: X-ZEvent-Signature
Format: mac = sha256(appId + data + timeStamp + OAsecretKey)
```

**Verification Code (Node.js):**

```javascript
const crypto = require("crypto");

function verifyWebhookSignature(appId, payload, timestamp, receivedSignature, secretKey) {
  const data = typeof payload === "string" ? payload : JSON.stringify(payload);
  const computed = crypto
    .createHash("sha256")
    .update(appId + data + timestamp + secretKey)
    .digest("hex");

  // Format: "mac = <hash>"
  const expectedSignature = `mac = ${computed}`;
  return crypto.timingSafeEqual(Buffer.from(receivedSignature), Buffer.from(expectedSignature));
}
```

### Text Message Event Payload

Based on Zalo webhook structure:

```json
{
  "event_name": "user_send_message",
  "sender": {
    "id": "USER_ID_STRING"
  },
  "recipient": {
    "id": "OA_ID_STRING"
  },
  "message": {
    "msg_id": "MESSAGE_ID",
    "text": "message content from user"
  },
  "timestamp": 1700000000
}
```

**Required Response:** 200 OK (fast response recommended)

### Replay/Idempotency

- **Status:** Not explicitly documented in Zalo docs
- **Standard webhook behavior:** Webhooks may retry on timeout/failure
- **Best practice:** Deduplicate by `message.msg_id` before processing
- **Implementation:** Store processed message IDs in Postgres with unique constraint

**Deduplication Schema:**

```sql
ALTER TABLE zalo_messages ADD CONSTRAINT unique_msg_id UNIQUE (msg_id);
```

---

## 2. User Identity

### OA User-ID Model

- **User ID stability:** Yes, stable per follower
- **Format:** String identifier (e.g., "2468458835296117922")
- **Source:** Provided in webhook `sender.id` field

### Follow vs DM Concept

- **Follow concept exists:** Users must "quan tâm" (follow) the OA to receive messages
- **Messaging restriction:** Recipients **must be followers** for outbound messages
- **Non-follower messaging:** Not supported (must follow first)
- **DM initiation:** Users can message OA without following, but OA cannot message back without follow

### Phone Resolution

- **User profile API:** [Lấy thông tin user](https://developers.zalo.me/docs/official-account/quan-ly/quan-ly-thong-tin-nguoi-dung/lay-thong-tin-user)
- **Phone access:** Not clearly documented; likely requires special permissions
- **Practical approach:** Ask user for phone/order code directly in conversation
- **Profile fields available:** `user_id_by_app`, `user_external_id`

**User Profile API Call:**

```javascript
const response = await fetch(`https://openapi.zalo.me/v2.0/oa/getprofile?user_id=${userId}`, {
  headers: { access_token: oaAccessToken },
});
```

---

## 3. sendMessage API

### Endpoint

```
POST https://openapi.zalo.me/v2.0/oa/message
```

### Authentication

- **Header:** `access_token: <OA_ACCESS_TOKEN>`
- **Token source:** OA Access Token (separate from app credentials)
- **Token lifetime:** 25 hours (refreshable)

### Request Body - Text Message

```json
{
  "recipient": {
    "user_id": "2468458835296117922"
  },
  "message": {
    "text": "Hello from NoelFoods bot!"
  }
}
```

### Media/Image Support

**Two-step process required:**

1. Upload image → get `attachment_id`
2. Send message with `attachment_id`

**Upload Image:**

```javascript
const formData = new FormData();
formData.append("file", imageBlob);

const uploadRes = await fetch("https://openapi.zalo.me/v2.0/oa/upload/image", {
  method: "POST",
  headers: { access_token: oaAccessToken },
  body: formData,
});
const { attachment_id } = await uploadRes.json();
```

**Send Image Message:**

```json
{
  "recipient": {
    "user_id": "2468458835296117922"
  },
  "message": {
    "attachment": {
      "type": "template",
      "payload": {
        "template_type": "media",
        "elements": [
          {
            "media_type": "image",
            "attachment_id": "YOUR_ATTACHMENT_ID"
          }
        ]
      }
    }
  }
}
```

### Reply vs Proactive

- **Reply:** Within webhook flow (async pattern - see section 6)
- **Proactive:** Allowed if user is follower
- **No 24h window:** Not explicitly documented for OA (unlike Facebook)

### Rate Limits

- **Message length:** 2,000 characters per text message
- **File attachment:** 5 MB max per file
- **Monthly quota:** Varies by OA tier (1-6 messages/month/follower)
- **Quota check:** [Kiểm tra hạn mức tin nhắn](https://developers.zalo.me/docs/official-account/quan-ly/quan-ly-thong-tin-oa/kiem-tra-han-muc-tin-nhan-oa)

### Quick Reply/Buttons/Templates

- **ZBS Template Messages:** Supported via Zalo Notification Service (ZNS)
- **Message types:**
  - Tin tư vấn (Consultation)
  - Tin giao dịch (Transactional)
  - ZNS templates
- **Documentation:** Primarily Vietnamese - see official docs
- **Quick replies:** Not clearly documented in English

---

## 4. Auth & Tokens

### Authentication Flow

1. **Register app** at [developers.zalo.me](https://developers.zalo.me)
2. **Get credentials:** `app_id`, `app_secret_key1`, `app_secret_key2`
3. **OA Authorization:** OAuth flow to get OA access

### OA Access Token

- **Lifetime:** 25 hours from issue
- **Refresh:** Supported via refresh token
- **Storage:** Store in secure DB (Postgres) or secrets manager
- **Refresh endpoint:** Token exchange API

**Token Storage Schema:**

```sql
CREATE TABLE zalo_tokens (
  id SERIAL PRIMARY KEY,
  oa_id VARCHAR(255) NOT NULL,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW()
);
```

### Webhook Secret

- **Separate from OA token:** Yes
- **Used for:** X-ZEvent-Signature verification
- **Storage:** Environment variable or secrets manager

### App Credentials

- **app_id:** Public identifier
- **app_secret_key1/2:** For OAuth flow
- **OA secret key:** For webhook signature verification

---

## 5. Registration/Fees/Prerequisites

### Registration Process

1. Visit [oa.zalo.me](http://oa.zalo.me)
2. Login with personal Zalo account
3. Choose OA type: Enterprise / Business Household
4. Submit verification documents

### Business Verification

**Required Documents:**

- Business Registration Certificate (Giấy Đăng ký kinh doanh)
- Complete with official stamps and signatures
- All pages of registration documents

### Cost Structure

- **Registration:** FREE to create OA
- **Service packages:** Tier-based with different features
- **Messaging fees:** VND 1,000-5,000 (US$0.04-0.20) per message beyond free tier
- **Free tier:** Varies by package (1-6 messages/month/follower)

### Prerequisites

- **Vietnamese phone number:** Required for registration
- **Business entity:** Required for Enterprise OA
- **Vietnam presence:** Likely required (business documents)

### Message Quota

- **Per follower:** 1-6 messages/month (tier-dependent)
- **Message types:** Consultation (Tư vấn) / Transaction (Giao dịch)
- **Quota check:** Available via API

**GO-LIVE BLOCKER:** Must complete business verification and select OA package before production use.

---

## 6. Async Reply Pattern

### Required Flow

```
Webhook Receipt → Respond 200 OK → Process Gemini → Send Reply via API
```

**Implementation Pattern:**

```javascript
// Webhook handler
app.post("/webhook/zalo", async (req, res) => {
  const { event_name, sender, message, timestamp } = req.body;

  // 1. Verify signature
  if (
    !verifyWebhookSignature(appId, req.body, timestamp, req.headers["x-zevent-signature"], oaSecret)
  ) {
    return res.status(401).send("Invalid signature");
  }

  // 2. Check deduplication
  const existing = await db.zalo_messages.findUnique({
    where: { msg_id: message.msg_id },
  });
  if (existing) return res.status(200).send("Already processed");

  // 3. Store message
  await db.zalo_messages.create({
    data: { msg_id: message.msg_id, user_id: sender.id, content: message.text },
  });

  // 4. Respond immediately
  res.status(200).send("Received");

  // 5. Process async (worker queue)
  await queue.add("process-message", {
    userId: sender.id,
    message: message.text,
    messageId: message.msg_id,
  });
});

// Worker processes message with Gemini
worker.process(async (job) => {
  const { userId, message } = job.data;

  // Call Gemini
  const response = await gemini.generate(message);

  // Send reply via API
  await sendMessage(userId, response.text);
});
```

### Hosting Implications

- **Webhook:** HTTP endpoint, public URL, HTTPS required
- **Domain verification:** DNS TXT record required
- **No persistent socket:** Unlike Zalo Personal
- **Worker:** Separate process for Gemini + API calls

---

## 7. Hosting/Networking

### Webhook Server Location

- **Vietnam IP requirement:** NOT required
- **HTTPS required:** Yes
- **Domain verification:** Required (DNS TXT record)
- **Public URL:** Yes, Zalo servers must reach your webhook

**Your Germany hosting:** ✅ **Compatible** - no Vietnam IP requirement found

### Domain Verification Process

1. Add DNS TXT record to your domain
2. Zalo verifies ownership
3. Webhook URL approved

### Outbound API Calls

- **Geo restriction:** No evidence of restrictions
- **From Germany:** Should work fine
- **Endpoint:** openapi.zalo.me (Zalo's servers)

---

## 8. Quota & Message Policy

### Daily/Monthly Quota

- **Per follower:** 1-6 messages/month (tier-dependent)
- **Message types:**
  - **Tư vấn (Consultation):** Customer service messages
  - **Giao dịch (Transactional):** Order updates, notifications
  - **ZNS templates:** Marketing messages (separate service)

### Quota Checking

**API Endpoint:**

```
GET https://openapi.zalo.me/v2.0/oa/getquota
```

**Response:**

```json
{
  "quota": {
    "total": 1000,
    "used": 450,
    "remaining": 550
  }
}
```

### Message Classification

- **Customer service:** Counts against quota
- **Promotional:** Requires ZNS template (separate quota)
- **Quality grading:** Good/Medium/Low based on negative reports

### Policy Notes

- **No spam:** Zalo monitors message quality
- **Followers only:** Can only message followers
- **Personalization:** Limited in some message types

---

## 9. Media Inbound

### User-Sent Media

- **Photos:** Supported (inbound from user)
- **File size limit:** 5 MB per attachment
- **Payload shape:** Not clearly documented in English
- **Processing:** Download from Zalo servers via attachment_id

**Expected Payload (based on patterns):**

```json
{
  "event_name": "user_send_message",
  "message": {
    "msg_id": "MSG_ID",
    "attachment": {
      "type": "image",
      "payload": {
        "attachment_id": "ATTACHMENT_ID",
        "url": "https://..." // optional
      }
    }
  }
}
```

### Voice Messages

- **Status:** Not clearly documented
- **Likely:** Supported via similar attachment pattern

### Media Download

```javascript
// Download media using attachment_id
const mediaRes = await fetch(
  `https://openapi.zalo.me/v2.0/oa/getattachment?attachment_id=${attachmentId}`,
  {
    headers: { access_token: oaAccessToken },
  },
);
```

---

## 10. Best Node Library

### Available Libraries

**1. zalo-sdk (NPM)**

- Package: `zalo-sdk`
- Features: Zalo Login + OpenAPI
- Maturity: unclear
- Link: [npmjs.com/package/zalo-sdk](https://npmjs.com/package/zalo-sdk)

**2. Community Libraries**

- `@nguyennhuy/zalo-api` - Updated 2 months ago
- `tungnguyentien/zalo-node-sdk` - GitHub
- `ChickenAI/zalo-node-oa` - OA-specific

### Recommendation

**Hand-roll with `fetch`:** Preferred over available SDKs

**Reasons:**

- **No clear official SDK:** All libraries appear community-maintained
- **Simple API:** Zalo OA API is straightforward REST
- **Full control:** Better error handling, token management
- **No dependency risk:** SDKs may be unmaintained

**Minimal Implementation:**

```javascript
// lib/zalo-oa-client.js
class ZaloOAClient {
  constructor(config) {
    this.appId = config.appId;
    this.appSecret = config.appSecret;
    this.oaSecret = config.oaSecret;
    this.accessToken = config.accessToken;
    this.baseUrl = "https://openapi.zalo.me/v2.0/oa";
  }

  async sendMessage(userId, text, attachmentId = null) {
    const body = {
      recipient: { user_id: userId },
      message: attachmentId
        ? {
            attachment: {
              type: "template",
              payload: { elements: [{ attachment_id: attachmentId }] },
            },
          }
        : { text },
    };

    const res = await fetch(`${this.baseUrl}/message`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        access_token: this.accessToken,
      },
      body: JSON.stringify(body),
    });

    return res.json();
  }

  async uploadImage(imageBuffer) {
    const formData = new FormData();
    formData.append("file", new Blob([imageBuffer]));

    const res = await fetch(`${this.baseUrl}/upload/image`, {
      method: "POST",
      headers: { access_token: this.accessToken },
      body: formData,
    });

    return res.json();
  }

  verifyWebhook(payload, signature, timestamp) {
    const data = typeof payload === "string" ? payload : JSON.stringify(payload);
    const computed = crypto
      .createHash("sha256")
      .update(this.appId + data + timestamp + this.oaSecret)
      .digest("hex");
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(`mac = ${computed}`));
  }
}
```

---

## Architecture Implications for NoelFoods

### Recommended Stack

```
┌─────────────────┐
│  Zalo OA Server │  (No VPN/24h socket needed!)
└────────┬────────┘
         │ HTTPS Webhook (POST)
         ▼
┌─────────────────────────┐
│  Node.js Webhook Server │  (Express/Fastify)
│  - Verify signature     │
│  - Respond 200 OK       │
│  - Queue message        │
└────────┬────────────────┘
         │
         ▼
┌─────────────────────────┐
│  Postgres + BullMQ       │
│  - Deduplicate msg_id    │
│  - Persist messages      │
│  - Worker queue          │
└────────┬────────────────┘
         │
         ▼
┌─────────────────────────┐
│  Gemini Worker           │
│  - Function calling      │
│  - CRM queries           │
│  - Generate response     │
└────────┬────────────────┘
         │
         ▼
┌─────────────────────────┐
│  Zalo OA API Client      │
│  - sendMessage           │
│  - Token refresh         │
└─────────────────────────┘
```

### Key Changes from Zalo Personal

| Aspect        | Zalo Personal                   | Zalo OA                       |
| ------------- | ------------------------------- | ----------------------------- |
| Connection    | 24h socket (banned from non-VN) | Webhook (HTTPS, no geo limit) |
| Auth          | Session cookies                 | OA Access Token (25h)         |
| Ban risk      | HIGH (non-VN IP)                | LOW (official API)            |
| Rate limits   | Unclear                         | Documented (tier-based)       |
| User identity | Phone number                    | User ID (phone via API?)      |
| Reply pattern | Direct via socket               | Async via API                 |

### Implementation Priority

1. **Register OA** + business verification (BLOCKING - takes 24h review)
2. **Domain verification** for webhook URL
3. **Webhook server** + signature verification
4. **Message deduplication** in Postgres
5. **Gemini integration** with function calling
6. **OA token management** + refresh logic
7. **Testing** with test followers

---

## Unresolved Questions

1. **24-hour messaging window:** Does Zalo OA enforce a 24h reply window like Facebook Messenger? (Not found in docs)

2. **Quick reply buttons:** Exact JSON structure for buttons/quick replies? (Docs in Vietnamese only)

3. **Phone resolution:** Can OA retrieve user phone via API, or must we ask users? (Profile API unclear)

4. **Webhook retry behavior:** Does Zalo retry failed webhooks? If so, what's the backoff policy?

5. **Message status webhooks:** Are there webhooks for message delivery/sent/read status?

6. **Image format support:** What image formats are accepted for upload? (JPEG, PNG, etc.)

7. **Voice message handling:** Are voice messages supported? If so, what's the payload structure?

8. **Batch messaging:** Can OA send same message to multiple users? Or must iterate?

9. **Rate limit headers:** Does Zalo return rate limit info in HTTP headers?

10. **Sandbox environment:** Is there a sandbox/test mode for development before OA approval?

---

## Sources

- [Zalo For Developers](https://developers.zalo.me/docs) - Main documentation
- [Zalo OA OpenAPI](https://developers.zalo.me/docs/api/official-account-api-230) - API overview
- [Webhook Overview](https://developers.zalo.me/docs/official-account/webhook/tong-quan) - Webhook setup
- [User Send Message Event](https://developers.zalo.me/docs/api/official-account-api/webhook/su-kien-nguoi-dung-gui-tin-nhan-post-3720) - Webhook payload
- [Send Consultation Message](https://developers.zalo.me/docs/api/official-account-api/gui-tin-va-thong-bao-qua-oa/gui-thong-bao-theo-mau-dinh-kem-anh-post-5068) - sendMessage API
- [Upload Image](https://developers.zalo.me/docs/official-account/tin-nhan/quan-ly-tin-nhan/upload-hinh-anh) - Image upload
- [OA Access Token](https://developers.zalo.me/docs/api/official-account-api/phu-luc/official-account-access-token-post-4307) - Authentication
- [Yellow.ai Zalo Docs](https://docs.yellow.ai/docs/platform_concepts/channelConfiguration/zalo) - Domain verification
- [Apilium Zalo Channel](https://apilium.com/ar/doc/mayros/channels/zalo) - Message limits (2000 char)
- [zalo-sdk NPM](https://npmjs.com/package/zalo-sdk) - Node.js SDK
- [DPS Media Zalo OA Guide](https://dps.media/en/use-free-zalo-oa-to-keep-in-touch-with-potential-customers/) - Features & automation
