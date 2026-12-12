# Brainstorm — Facebook Messenger CSKH Bot

> Channel adapter #2 của core bot (cùng core với [[zalo]] CSKH bot).
> Source design ref: `plans/reports/brainstormer-260627-2348-zalo-customer-care-bot.md` (DESIGN APPROVED).
> Status: DESIGN APPROVED. Next: `/ck:plan`.

---

## 1. Problem statement

NoelFoods CRM (kho đông lạnh, 1 admin) đã có plan bot CSKH trên **Zalo** (personal, zca-js). Cần thêm kênh **Facebook Messenger** để khách tra cứu qua Page FB (khách không dùng Zalo). Cùng luồng: `User → Messenger → webhook → LLM tool-calling query CRM → reply`.

## 2. Constraints (đã chốt với user)

| Quyết định       | Chọn                                                        | Lý do                                                          |
| ---------------- | ----------------------------------------------------------- | -------------------------------------------------------------- |
| Kênh             | **Messenger inbox** (webhook)                               | Phổ biến nhất, API chính thức, 0 rủi ro ban (vs Zalo personal) |
| Bot              | **AI tự nhiên** (LLM tool-calling)                          | Dữ liệu số liệu (giá/tồn/nợ) cần chính xác → tool, không RAG   |
| Phạm vi          | **READ-ONLY** (tư vấn + tra cứu), auth SĐT cho data cá nhân | Tạo đơn write nguy hiểm → YAGNI                                |
| Memory hội thoại | **In-memory ephemeral** (ring buffer per PSID, TTL)         | Theo yêu cầu user, không persist tin nhắn                      |
| Auth PII         | **SĐT-only**                                                | Local biz, rủi ro thấp                                         |
| LLM              | **Withly router** (OpenAI-compatible, tool calling)         | Đã có Phase 06, rẻ, chuẩn tool-use                             |
| Release          | **Production** → cần **App Review**                         | User chọn public cho khách thật                                |
| Persist pairing  | **`Customer.facebookPsid`** (đề xuất, chờ confirm)          | DRY với Zalo, UX pair 1 lần                                    |

## 3. Approaches đã đánh giá

### 3a. LLM ↔ Data

- **RAG** — ❌ reject. Giá/tồn/nợ thay đổi liên tục, hallucinate, phải re-embed.
- **Tool-calling** — ✅ chọn. Query Prisma real-time, số chính xác 100%.
- **Stuff catalog vào system prompt** — ✅ bổ sung (catalog nhỏ vài chục SP < 8K tokens). Giảm tool-call thừa cho FAQ giá.

### 3b. Webhook hosting

- **TanStack Start Server Route** (`createFileRoute` + `server.handlers`) — ✅ chọn. Cùng process CRM, không cần worker.
- **Worker tách rời** — ❌ reject cho FB (chỉ Zalo cần vì socket always-on). FB là request-response.
- **Express service riêng** — ❌ reject. Repo KHÔNG Express (TanStack server fns).

### 3c. Auth pairing

- **Pair mỗi lần (in-memory only)** — ☐ UX xấu (pair lại sau restart), nhưng đúng "không persist".
- **Persist `facebookPsid`** — ✅ đề xuất. PSID = opaque ID (không PII như SĐT), DRY với Zalo (`zaloId`), UX pair 1 lần.

## 4. DRY — Facebook = channel adapter #2

Reuse **toàn bộ core** đã thiết kế cho Zalo. Chỉ thêm 1 channel impl + 1 webhook route.

```mermaid
flowchart TD
    subgraph CORE[Bot Core — DÙNG CHUNG Zalo+FB]
      STATE[user-state: GUEST/PAIRING/PAIRED]
      TOOLS[tools: searchProducts, getFaq,<br/>getCustomerByPhone, getActiveOrders, getOutstandingDebt]
      LLM[Withly router + tool calling]
      PROMPT[system prompt VN]
    end
    Z[Zalo adapter<br/>zca-js socket<br/>worker] --> CORE
    FB[FB Messenger adapter<br/>webhook Server Route] --> CORE
    CORE -->|real-time| PRISMA[(Prisma + Postgres)]
    CORE --> Z
    CORE --> FB
```

### ChannelAdapter interface (có sẵn từ plan Zalo)

```
interface ChannelAdapter {
  onMessage(handler): void   // inbound
  send(threadId, text): Promise  // outbound + chunking (FB limit 2000 char text)
  start(): Promise<void>
}
```

- Impl Zalo: `ZaloPersonalAdapter` (zca-js, worker).
- Impl FB (MỚI): `FacebookMessengerAdapter` (webhook + Send API v23.0+).

## 5. Architecture — Facebook adapter

### 5.1 High-level flow

```mermaid
flowchart LR
    KH[Khách nhắn<br/>Messenger] -->|POST webhook| WH[/webhook/facebook-messenger<br/>Server Route/]
    WH -->|verify X-Hub-Signature<br/>ack 200 fire-and-forget| KH
    WH --> ADAPT[FB Messenger adapter]
    ADAPT --> CORE[Bot core<br/>3-state + tools + LLM]
    CORE --> SEND[Send API<br/>POST /v23.0/me/messages]
    SEND --> KH
```

### 5.2 Webhook handler (Server Route)

- **GET** `/webhook/facebook-messenger` — verify: `hub.mode=subscribe` + `hub.verify_token` → return `hub.challenge` plain text 200.
- **POST** — parse `entry[].messaging[]` → lấy `sender.id` (PSID) + `message.text` → **verify HMAC SHA256** (`X-Hub-Signature-256`, APP_SECRET) → ack 200 ngay → fire-and-forget `processMessage().catch()`.
- Idempotency: dedupe `message.mid` (in-memory Set, TTL 5p) chống FB resend.

### 5.3 Send (outbound)

- `POST https://graph.facebook.com/v23.0/me/messages?access_token=PAGE_TOKEN`
- payload `{recipient:{id:PSID}, message:{text}}`. Chunk text > 2000 char.
- 24h window: reply trong 24h sau tương tác cuối (Message Tags deprecated 10/02/2026 → chỉ còn window).

## 6. 3-state user model (reuse Zalo)

- **GUEST** (chưa pair): tools `searchProducts`, `getFaq`. Hỏi info chung OK.
- **PAIRING**: hỏi "đơn/nợ của tôi" → bot hỏi SĐT → `normalizeVietnamesePhone` (có sẵn `customer-service`) → lookup `Customer` → khớp → set `Customer.facebookPsid` → PAIRED.
- **PAIRED**: +tools `getActiveOrders`, `getOutstandingDebt`, `getCustomerByPhone`. Tự nhận diện lần sau (qua `facebookPsid`), không hỏi lại SĐT.

**Security**: tool data cá nhân chỉ enable ở PAIRED. Guest nhập SĐT tay → không cho tra cứu (chống đoán SĐT khách khác).

## 7. Tools (reuse plan Zalo, 5 tool)

| Tool                        | Trạng thái | Prisma query                               |
| --------------------------- | ---------- | ------------------------------------------ |
| `searchProducts(query)`     | GUEST+     | `Product` + `SUM(InventoryMovement.delta)` |
| `getFaq(topic)`             | GUEST+     | const map / bảng FAQ                       |
| `getCustomerByPhone(phone)` | PAIRED     | `Customer` by id (đã resolve qua PSID)     |
| `getActiveOrders(phone)`    | PAIRED     | `Order` where customer+status              |
| `getOutstandingDebt(phone)` | PAIRED     | `Order` where payment=DEBT                 |

Giá/tồn **luôn query real-time**, KHÔNG cache.

## 8. Schema change (CRM)

```prisma
model Customer {
  // ...existing (phone @index)...
  facebookPsid  String?  @unique   // map pairing PSID ↔ customer
  zaloId        String?  @unique   // (từ plan Zalo)
  @@index([facebookPsid])
}
```

2 trường channel-id song song (1 khách có thể dùng cả Zalo + FB). Migration nhỏ.

## 9. Module layout

```
src/
├─ bot/                          # CORE — DÙNG CHUNG (refactor từ zalo-bot)
│  ├─ channel-adapter.ts         # interface
│  ├─ state/user-state.ts        # resolve GUEST/PAIRING/PAIRED (đa kênh: zaloId|facebookPsid)
│  ├─ state/pairing.ts           # verify SĐT ↔ Customer, save channelId
│  ├─ llm/withly.client.ts       # OpenAI-compatible, tool calling
│  ├─ llm/tools.ts               # 5 tool + dispatch
│  ├─ llm/prompt.ts              # system prompt VN (CSKH NoelFoods)
│  ├─ tools/*.ts                 # 5 tool impl (Prisma)
│  ├─ messaging/chunk.ts         # ≤2000 char
│  └─ convo-memory.ts            # in-memory ring buffer per PSID/zaloId, TTL
├─ channels/
│  ├─ facebook-messenger.adapter.ts   # MỚI: webhook inbound + Send API
│  └─ zalo-personal.adapter.ts        # (plan Zalo, worker)
├─ routes/
│  └─ webhook/facebook-messenger.ts   # MỚI: Server Route GET+POST
└─ server/
   ├─ messenger-api.server.ts    # Send API, signature verify, dedupe
   └─ ... (reuse customer/order/report-service)
```

File < 200 dòng, kebab-case, theo `docs/code-standards.md`.

## 10. Deploy topology

```
Dokku
├─ web:    node .output/server/index.mjs   ← CRM + FB webhook (Server Route, cùng process)
└─ worker: node zalo-bot/index.mjs         ← (plan Zalo, always-on socket)
```

FB bot **không cần worker mới** — webhook chạy trong web CRM. Keep-alive cron hit `/health` tránh cold start → FB webhook timeout.

## 11. App Review (Phase B — production)

User chọn production → bắt buộc (FB `pages_messaging` Advanced Access):

| Yêu cầu                | Cách                                                                                           | Note                                                    |
| ---------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| **Privacy Policy URL** | Route public `/chinh-sach-bao-mat` (static) trong CRM                                          | Bot KHÔNG store data → story sạch                       |
| **Data Deletion URL**  | Server Route POST `/facebook/data-deletion` — parse signed_request → return `confirmation_url` | Vì không persist → return "no data stored" confirmation |
| **Screencast**         | User quay video (Login + permission + nhắn tin + Send API curl)                                | Manual                                                  |
| Permission             | `pages_messaging`, `pages_manage_metadata`, `pages_show_list`                                  | `pages_messaging` + `pages_manage_metadata` cần review  |

Review time 1–3 ngày. **Tin vui**: bot ephemeral (in-memory + read-only lookup) → "data retention: we store nothing" → dễ pass.

**Chiến lược 2 phase (bắt buộc dù user muốn prod ngay):**

- **Phase A** — build hoàn chỉnh, test với admin/dev (Developer mode, 0 review). Verify AI + auth flow thật.
- **Phase B** — App Review (privacy policy + data deletion + screencast) → Live mode cho khách thật.

## 12. Risks & mitigations

| Rủi ro                                  | Severity | Mitigation                                                         |
| --------------------------------------- | -------- | ------------------------------------------------------------------ |
| LLM hallucinate giá/tồn                 | Cao      | Catalog read-only stuff + tool query real-time + prompt cấm bịa số |
| SĐT bị mạo danh (guest đoán SĐT)        | Cao      | Tool data cá nhân chỉ khi PAIRED; guest không có tool customer     |
| Webhook cold start timeout              | TB       | keep-alive cron `/health`; `nginx:set x-buffering off`             |
| Duplicate event FB resend               | Thấp     | dedupe `mid` in-memory TTL 5p                                      |
| Token cost spam                         | TB       | rate-limit per PSID (5–10 msg/phút)                                |
| App Review bị reject                    | TB       | Privacy story sạch (no data stored); screencast rõ ràng            |
| PSID leak pairing inconsistency vs Zalo | TB       | Quyết persist `facebookPsid` (§8)                                  |
| 24h window giới hạn follow-up           | Thấp     | Use case reply-trong-24h OK; không proactive outreach              |

## 13. Success criteria (MVP)

- [ ] Webhook verify (GET) pass FB Dashboard.
- [ ] Khách nhắn → bot reply AI (catalog/FAQ) đúng số liệu CRM.
- [ ] Khách hỏi "đơn của tôi" → bot hỏi SĐT → pair → trả đơn/nợ đúng.
- [ ] Paired nhắn lại → tự nhận diện qua `facebookPsid`, không hỏi lại SĐT.
- [ ] Reply > 2000 char → tự chunk, không lỗi.
- [ ] HMAC signature verify hoạt động (request sai sig → 403).
- [ ] (Phase B) App Review pass → Live mode.

## 14. Validation

- Unit: mỗi tool + webhook handler (signature verify, dedupe).
- E2E: tài khoản FB test → guest/pairing/paired.
- So khớp số liệu bot vs CRM UI (giá, tồn, nợ) 100%.

## 15. Next steps

1. **`/ck:plan`** với context design này → plan chi tiết:
   - Phase 1: env (FB App, Page Token, verify token, app secret) + refactor extract `src/bot/` core từ zalo-bot plan.
   - Phase 2: schema migration (`facebookPsid`) + FB Messenger adapter.
   - Phase 3: webhook Server Route + signature verify + dedupe.
   - Phase 4: wire adapter vào bot core (3-state + tools + Withly).
   - Phase 5: E2E test (Developer mode).
   - Phase 6: App Review (privacy policy route + data deletion endpoint + screencast) → Live.
2. Tạo Facebook Business App + Page Access Token (user làm).
3. Quay screencast (user làm, Phase B).

---

## Unresolved questions

1. **Persist pairing?** — Đề xuất persist `Customer.facebookPsid` (opaque ID, không PII) cho UX pair-1-lần (DRY Zalo). Nếu user kiên quyết ephemeral hoàn toàn → khách pair lại sau restart (chấp nhận UX kém). **Cần confirm trước /ck:plan.**
2. **FAQ content** — chủ kho cung cấp nội dung FAQ thực (giờ giao, khu vực, bảo quản, đổi trả).
3. **Withly key** — dùng chung key CRM hay key riêng bot (isolate cost/quota)?
4. **Core refactor timing** — extract `src/bot/` core ngay (trước cả Zalo) hay Facebook dùng core khi Zalo đã xong? Đề xuất: extract core như phần chung, cả 2 kênh cùng dùng.
5. **Privacy Policy nội dung** — cần lawyer/review hay dùng template CSKH chuẩn VN?
6. **Rate-limit chính sách** — 5 hay 10 msg/phút per PSID? Default 10.
