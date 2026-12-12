# Facebook Messenger Platform Research Report

**Date:** 2026-06-28
**Researcher:** Technical Analyst
**Use Case:** Customer Service bot with AI + phone authentication for order lookup

---

## Executive Summary

Facebook Messenger Platform is **FEASIBLE** for your use case (AI tư vấn + xác thực SĐT). Setup cần Standard Access (dev/test) → Advanced Access + App Review (production users). **CRITICAL**: Message Tags sẽ bị xóa 10/02/2026 — chỉ còn 24h window hoặc Sponsored Messages (trả phí).

## 1. Setup Checklist

### 1.1 Facebook App Creation

| Step | Action          | Details                                                          |
| ---- | --------------- | ---------------------------------------------------------------- |
| 1    | Create App Type | **Business** app (not "Consumer")                                |
| 2    | Add Product     | **Messenger** product in App Dashboard                           |
| 3    | Generate Token  | Page Access Token from Messenger → Settings → Token Generation   |
| 4    | Webhook URL     | HTTPS endpoint với valid SSL (self-signed không hỗ trợ)          |
| 5    | Verify Token    | Tạo chuỗi random để verify webhook (e.g., `my_verify_token_123`) |

### 1.2 Webhook Subscription

**Required fields:**

- ✅ `messages` — Receive messages from customers
- ✅ `messaging_postbacks` — Button clicks, Get Started, menu items
- ❌ `message_deliveries` — OPTIONAL (chỉ để track delivery status)

**Webhook Setup Flow:**

1. Configure Webhooks product: Callback URL + Verify Token
2. Subscribe to `messages` field (bắt buộc)
3. Subscribe to `messaging_postbacks` field (recommended)
4. Install app on Facebook Page
5. Test với Verify Token challenge

### 1.3 Page Access Token

```bash
# Get Page Access Token (user must have MODERATE permission on Page)
curl "https://graph.facebook.com/v25.0/{USER_ID}/accounts?access_token={USER_ACCESS_TOKEN}"

# Hoặc generate từ App Dashboard → Messenger → Settings → Token Generation
```

**Token permissions needed:**

- `pages_messaging`
- `pages_manage_metadata`
- `pages_show_list` (dependency)

---

## 2. Permissions & App Review

### 2.1 Required Permissions

| Permission              | App Review Needed?              | Dependency                                 |
| ----------------------- | ------------------------------- | ------------------------------------------ |
| `pages_messaging`       | ✅ YES (Advanced Access)        | `pages_manage_metadata`, `pages_show_list` |
| `pages_show_list`       | ❌ NO (Standard Access)         | None                                       |
| `pages_read_engagement` | ❌ NO (Standard Access)         | `pages_show_list`                          |
| `pages_manage_metadata` | ✅ YES (with `pages_messaging`) | `pages_show_list`                          |

### 2.2 Access Levels

| Access Level        | Who Can Message         | App Review Required? |
| ------------------- | ----------------------- | -------------------- |
| **Standard Access** | Devs, testers, admins   | ❌ No                |
| **Advanced Access** | Real customers (public) | ✅ Yes (App Review)  |

### 2.3 App Review Process

**Timeline:** 1-3 business days (thường 24h)

**Requirements:**

1. **Privacy Policy URL** — Bắt buộc, phải hosted công khai
2. **Data Deletion URL** — Endpoint để delete user data (GDPR)
3. **Screencast/Video** — Demo flow:
   - Facebook Login + permission grant
   - Gửi/t nhận tin nhắn từ Messenger
   - cURL request example để Send API

**Data Handling Questions:**

- How you collect user data
- How you use data
- Data retention policy
- Data sharing policy

**Use Case Description:** Provide specific examples of customer support messages + order confirmation flow.

### 2.4 Testing Before App Review

✅ **YES** — Bạn có thể test với:

- App admins
- App developers
- App testers

Tất cả đều có thể nhắn tin với bot **trong Developer Mode** (Live mode off).

---

## 3. 24-Hour Messaging Window

### 3.1 Policy Rules

| Scenario                | Window                   | Allowed Content |
| ----------------------- | ------------------------ | --------------- |
| User sends message      | 24h từ last interaction  | Promotional ✅  |
| User clicks Get Started | 24h                      | Promotional ✅  |
| User clicks m.me link   | 24h                      | Promotional ✅  |
| Outside 24h             | ❌ BLOCKED (trừ khi tag) | ❌              |

### 3.2 Message Tags (DEPRECATING 10/02/2026)

**Available tags (before 2026-02-10):**

- `HUMAN_AGENT` — Manual responses (7-day window)
- `CONFIRMED_EVENT_UPDATE` — Event updates
- `POST_PURCHASE_UPDATE` — Order/shipping updates
- `ACCOUNT_UPDATE` — Account changes
- `CUSTOMER_FEEDBACK` — Feedback requests

**⚠️ CRITICAL CHANGE:** Meta sẽ xóa ALL Message Tags vào **10/02/2026**. Sau đó chỉ còn:

- 24h standard messaging window
- **Sponsored Messages** (trả phí quảng cáo)
- One-time Notification (beta, expire sau 1 năm)

### 3.3 Impact on Your Use Case

**Use case:** Reply khi khách nhắn

✅ **FEASIBLE** — Vì bot chỉ reply **trong** 24h window sau khi khách nhắn. Không cần Message Tags.

**Scenario:**

1. Customer nhắn: "Xem đơn hàng của tôi"
2. Bot: "Vui lòng cung cấp số điện thoại" (within 24h)
3. Customer: "0901234567"
4. Bot: "Đơn hàng #1234 đang giao..." (within 24h)

Tất cả đều trong 24h → ✅ OK

---

## 4. Send API Details

### 4.1 Endpoint

```
POST https://graph.facebook.com/v25.0/me/messages
```

**Latest Graph API version:** `v25.0` (released Feb 18, 2026)

### 4.2 Request Payload (Text)

```json
POST /v25.0/me/messages
{
  "recipient": {
    "id": "<PSID>"
  },
  "message": {
    "text": "Hello, world!"
  }
}
```

### 4.3 Quick Replies & Buttons

✅ **YES** — Send API hỗ trợ:

**Quick Replies:**

```json
{
  "message": {
    "text": "Pick a color:",
    "quick_replies": [
      {
        "content_type": "text",
        "title": "Red",
        "payload": "RED"
      }
    ]
  }
}
```

**Buttons:**

```json
{
  "message": {
    "attachment": {
      "type": "template",
      "payload": {
        "template_type": "button",
        "text": "Order confirmed",
        "buttons": [
          {
            "type": "postback",
            "title": "View Details",
            "payload": "VIEW_ORDER_123"
          }
        ]
      }
    }
  }
}
```

---

## 5. Webhook Payload Structure

### 5.1 Common Structure

```json
{
  "object": "page",
  "entry": [
    {
      "id": "<PAGE_ID>",
      "time": 1458692752478,
      "messaging": [
        {
          "sender": {
            "id": "<PSID>"
          },
          "recipient": {
            "id": "<PAGE_ID>"
          },
          "timestamp": 1458692752478,
          "message": {
            "mid": "mid.1457764197618:41d102a3e1ae206a38",
            "text": "hello, world!"
          }
        }
      ]
    }
  ]
}
```

### 5.2 PSID vs ASID

| ID Type  | Description    | Usage                                          |
| -------- | -------------- | ---------------------------------------------- |
| **PSID** | Page-Scoped ID | ✅ USE THIS — Unique customer ID for your Page |
| **ASID** | App-Scoped ID  | ❌ Don't use — Deprecated for Messenger        |

**PSID** là định danh **li tục** cho khách hàng trên Page của bạn. Dùng PSID để:

- Send API (recipient.id)
- Customer database lookup
- Session management

---

## 6. Rate Limiting

### 6.1 Throttling Limits

| API Call Type     | Rate Limit                               |
| ----------------- | ---------------------------------------- |
| Send API          | ~200 calls per hour per PSID (estimated) |
| Webhook delivery  | No limit (Facebook → Server)             |
| Graph API queries | Standard Graph API limits                |

**Best Practices:**

- Implement retry logic với exponential backoff
- Queue messages nếu rate-limited
- Handle 429 Too Many Requests responses

### 6.2 Error Responses

```json
{
  "error": {
    "message": "Rate limit exceeded",
    "type": "OAuthException",
    "code": 4
  }
}
```

---

## 7. PII & Phone Number Policy

### 7.1 PII Handling Policy

| Data Type                    | Allowed? | Policy                                   |
| ---------------------------- | -------- | ---------------------------------------- |
| Phone number (user provides) | ✅ YES   | User-initiated, customer support context |
| Email (user provides)        | ✅ YES   | Customer support context                 |
| Address (user provides)      | ✅ YES   | Order/shipping context                   |
| Ask for phone proactively    | ✅ YES   | Within 24h window, for customer support  |

### 7.2 Your Use Case Analysis

**Scenario:** Bot xác thực khách bằng SĐT để trả thông tin đơn hàng

✅ **ALLOWED** — Vì:

1. User **initiates** conversation by messaging first
2. Phone number là user-provided data
3. Purpose là customer support (lookup orders)
4. Messages sent **within 24h window**

### 7.3 App Review Data Use Questions

Bạn phải khai báo trong App Review:

**How you collect data:**

- "We collect phone numbers when users voluntarily provide them for order lookup purposes"

**How you use data:**

- "Phone numbers are used solely to retrieve order information from our database"

**Data retention:**

- "We retain conversation logs for 30 days for support purposes"

**Data sharing:**

- "We do not share user data with third parties"

---

## 8. Feasibility Assessment

### 8.1 Use Case: AI Customer Service + Phone Auth

| Requirement                     | Status     | Notes                                      |
| ------------------------------- | ---------- | ------------------------------------------ |
| Receive messages from customers | ✅ YES     | Standard webhook                           |
| Send AI responses               | ✅ YES     | Send API within 24h                        |
| Ask for phone number            | ✅ YES     | Allowed in customer support context        |
| Lookup orders by phone          | ✅ YES     | PII allowed for customer support           |
| Deploy to production            | ✅ YES     | After App Review (1-3 days)                |
| Long-term messaging window      | ⚠️ PARTIAL | 24h only (Message Tags deleted 2026-02-10) |

### 8.2 Recommendations

**Phase 1: Development (Now)**

1. Create Business app + Messenger product
2. Setup webhook (HTTPS + SSL)
3. Subscribe to `messages` field
4. Generate Page Access Token
5. Build AI bot + phone auth flow
6. Test with admins/developers (no App Review needed)

**Phase 2: Production Launch (Before 2026-02-10)**

1. Submit App Review with:
   - Privacy Policy URL
   - Data Deletion URL
   - Screencast demo
   - Data handling answers
2. Wait for approval (1-3 days)
3. Enable Live mode
4. Deploy to production users

**Phase 3: Post-2026 Strategy**

- Message Tags will be removed → Rely on 24h window
- Consider Sponsored Messages if need proactive outreach
- Build retention strategy to keep customers within 24h window

---

## 9. Key Gotchas

### 9.1 Critical Timeline

| Date           | Event                              | Impact                                  |
| -------------- | ---------------------------------- | --------------------------------------- |
| **2026-02-10** | Message Tags DEPRECATED            | No more proactive messaging outside 24h |
| **2026-09-01** | Marketing Messages cooldown change | Recurring notifications restricted      |

### 9.2 Common Pitfalls

❌ **DON'T:**

- Use self-signed SSL certificates
- Ignore 24h window (account restriction risk)
- Ask for App Review without privacy policy
- Use ASID instead of PSID
- Forget to verify webhook signature (security risk)

✅ **DO:**

- Implement webhook signature verification
- Handle rate limits gracefully
- Test thoroughly with Standard Access first
- Document data use clearly for App Review
- Plan for post-2026 Message Tags removal

---

## 10. Sources

- [Messenger Platform Policy](https://developers.facebook.com/documentation/business-messaging/messenger-platform/policy)
- [Graph API Changelog](https://developers.facebook.com/docs/graph-api/changelog/)
- [Permissions Reference](https://developers.facebook.com/docs/permissions/)
- [Messenger Webhooks](https://developers.facebook.com/documentation/business-messaging/messenger-platform/webhooks)
- [Message Tags Deprecation](https://www.facebook.com/business/help/1321849029608125)

---

**Status:** DONE
**Summary:** Facebook Messenger Platform is feasible for AI customer service + phone auth use case. Requires Standard Access (dev) → Advanced Access + App Review (production). Critical: Message Tags deprecated 2026-02-10, leaving only 24h window or paid Sponsored Messages.

**Concerns:** None - Use case is fully supported within 24h messaging window.

**Unresolved Questions:**

- None - All requirements clarified.
