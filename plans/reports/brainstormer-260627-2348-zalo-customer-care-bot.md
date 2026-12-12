# Brainstorm — Zalo Customer Care Bot 24/7

> Source ref: openclaw `zalouser` channel (`zca-js@2.1.2`), học theo pattern, triển khai trên NoelFoods CRM.
> Status: DESIGN APPROVED (chốt với user). Next: `/ck:plan`.

---

## 1. Problem statement

NoelFoods CRM (kho đông lạnh, 1 admin) hiện chỉ phục vụ trong web nội bộ. Cần **bot Zalo CSKH 24/7** để khách tự tra cứu khi chủ kho không trực, giảm tải câu hỏi lặp.

**Flow mong muốn (user):** `User → Zalo personal → Call API → LLM query embed data → Response`

**Giải nghĩa "embed data"** = LLM có quyền truy vấn data CRM qua function calling (KHÔNG phải RAG).

## 2. Constraints (đã chốt với user)

| Quyết định | Chọn                                               | Lý do                                               |
| ---------- | -------------------------------------------------- | --------------------------------------------------- |
| Kênh Zalo  | **Personal phụ** (zca-js, dedicated SIM/tài khoản) | MVP nhanh, 0 phí. Tài khoản chính không dùng.       |
| LLM ↔ Data | **Tool-calling** (Gemini function calling)         | Data structured số liệu → RAG hallucinate giá/tồn.  |
| Pairing    | **2 cấp (guest + lazy identity)**                  | Hỏi info chung = công khai; data cá nhân = cần SĐT. |
| Scope MVP  | **READ-ONLY** (tra cứu + FAQ)                      | Đặt đơn (write) nguy hiểm → để sau (YAGNI).         |
| Deploy     | **Worker tách rời**, share `DATABASE_URL`          | Socket always-on, cô lập với web CRM.               |
| LLM        | **Gemini** qua `@google/genai` (đã có trong CRM)   | Không thêm dependency.                              |

## 3. Approaches đã đánh giá

### 3a. LLM ↔ Data

- **RAG (vector search)** — ❌ reject. Số liệu (giá/tồn/nợ) hallucinate, đổi liên tục phải re-embed.
- **Tool-calling** — ✅ chọn. Query Prisma real-time, số chính xác 100%.
- **Lai (RAG + tools)** — ❌ reject. Overkill cho MVP, 2 infra.

### 3b. Kênh Zalo

- **Personal (zca-js)** — ✅ MVP. Rủi ro ban → giảm qua allowlist + tài khoản phụ.
- **Official Account (OA)** — ☐ mid-term. Webhook chính thức, 0 ban, cần đăng ký/phí. `ChannelAdapter` tách để swap sau.

### 3c. Pairing

- **Pairing bắt buộc tất cả** — ❌ reject. Cản trở khách hỏi giá (friction).
- **Lazy identity (3 trạng thái)** — ✅ chọn. Guest hỏi info OK, pair chỉ khi cần data cá nhân.

## 4. Architecture

### 4.1 High-level flow

```mermaid
flowchart TD
    U[User nhắn Zalo personal] --> SOCK[zca-js persistent socket]
    SOCK -->|listener 'message'| NORM[normalize inbound msg]
    NORM --> STATE{user state?}
    STATE -->|GUEST| TOOLS_G[tools: searchProducts, getFaq]
    STATE -->|ask 'don cua toi'| ASK[Bot hỏi SĐT]
    ASK --> VERIFY{SĐT khớp Customer?}
    VERIFY -->|yes| SAVE[lưu zaloId ↔ customerId]
    VERIFY -->|no| ASK
    STATE -->|PAIRED| TOOLS_P[tools: +getActiveOrders, getOutstandingDebt, getCustomer]
    TOOLS_G --> GEM[Gemini + function calling]
    TOOLS_P --> GEM
    GEM -->|gọi tool real-time| PRISMA[(Prisma + Postgres CRM)]
    GEM -->|câu trả lời TV| CHUNK[chunk ≤2000 chars]
    CHUNK --> SEND[api.sendMessage]
    SEND --> U
```

### 4.2 3-state user model

```
┌─ GUEST (chưa pair) ─────────────────────┐
│ enabled tools: searchProducts, getFaq    │
│ data access: chỉ product/FAQ công khai   │
└──────────────────────────────────────────┘
            │ hỏi đơn/nợ cá nhân
            ▼
┌─ PAIRING (verify SĐT) ──────────────────┐
│ bot hỏi SĐT → check trong Customer       │
│ khớp → lưu Customer.zaloId → PAIRED      │
└──────────────────────────────────────────┘
            ▼
┌─ PAIRED (zaloId ↔ customerId) ──────────┐
│ +tools: getActiveOrders, getOutstanding- │
│  Debt, getCustomerByPhone                │
│ tự nhận diện lần sau, không hỏi lại      │
└──────────────────────────────────────────┘
```

**Security**: tool data cá nhân CHỈ enable ở trạng thái PAIRED. Guest nhập SĐT tay → KHÔNG cho tra cứu (chống lộ đơn/nợ khách khác nếu đoán đúng SĐT).

### 4.3 Deploy topology

```
Dokku
├─ web:   node .output/server/index.mjs   ← withly-crm (hiện tại, không đổi)
└─ worker: node zalo-bot/index.mjs         ← MỚI (always-on socket)
            └─ share DATABASE_URL (đọc chung CRM)
            └─ Gemini API key (env)
```

2 process độc lập. Restart CRM ≠ gián đoạn bot. Bot crash ≠ sập CRM.

## 5. Schema change (CRM)

Thêm 1 trường vào `Customer`:

```prisma
model Customer {
  // ...existing...
  zaloId  String?  @unique   // map pairing zaloId ↔ customer (lazy pair)
  @@index([zaloId])
}
```

Không model mới. Migration nhỏ. Map lưu 1-1 (1 khách = 1 Zalo).

## 6. Tools spec (Gemini function calling)

| Tool                        | Trạng thái | Mô tả                                  | Prisma query                               |
| --------------------------- | ---------- | -------------------------------------- | ------------------------------------------ |
| `searchProducts(query)`     | GUEST+     | Tìm SP theo tên fuzzy, trả tên/giá/tồn | `Product` + `SUM(InventoryMovement.delta)` |
| `getFaq(topic)`             | GUEST+     | FAQ tĩnh: giờ giao, khu vực, bảo quản  | const map / bảng FAQ                       |
| `getCustomerByPhone(phone)` | PAIRED     | Profile khách (tag, ghi chú)           | `Customer` by id (đã resolve)              |
| `getActiveOrders(phone)`    | PAIRED     | Đơn PROCESSING + mã DH-NNNN            | `Order` where customer+status              |
| `getOutstandingDebt(phone)` | PAIRED     | Nợ chưa PAID + aging                   | `Order` where payment=DEBT                 |

**Quy tắc**: giá/tồn query real-time mỗi lần, không cache.

## 7. Channel adapter (bảo hiểm swap kênh)

```
interface ChannelAdapter {
  onMessage(handler): void        // subscribe inbound
  send(threadId, text): Promise   // outbound + chunking
  start(): Promise<void>          // login/connect
}
```

- Impl 1: `ZaloPersonalAdapter` (zca-js). Mặc định MVP.
- Impl 2 (sau): `ZaloOaAdapter` (webhook). Core bot KHÔNG đổi.

## 8. Module layout (worker service — đề xuất)

```
zalo-bot/                      # service riêng (hoặc src/zalo-bot/ trong CRM repo)
├─ index.ts                    # bootstrap: init adapter + Gemini + listener loop
├─ adapters/
│  └─ zalo-personal.adapter.ts # zca-js: loginQR/login, listener, sendMessage
├─ state/
│  ├─ user-state.ts            # resolve GUEST/PAIRING/PAIRED (read Customer.zaloId)
│  └─ pairing.ts               # verify SĐT ↔ Customer, save zaloId
├─ llm/
│  ├─ gemini.client.ts         # @google/genai wrapper
│  ├─ tools.ts                 # 5 tool definitions + handler dispatch
│  └─ prompt.ts                # system prompt (VN, role CSKH NoelFoods)
├─ tools/
│  ├─ search-products.ts       # Prisma query
│  ├─ get-faq.ts
│  ├─ get-customer.ts
│  ├─ get-active-orders.ts
│  └─ get-outstanding-debt.ts
├─ messaging/
│  └─ chunk.ts                 # split ≤2000 chars (Zalo limit)
├─ config.ts                   # env: GEMINI_KEY, DATABASE_URL, allowlist
└─ credentials/                # zca-js session {imei,cookie,userAgent} (gitignore)
```

File <200 dòng, kebab-case, theo `docs/code-standards.md`.

## 9. Key openclaw patterns áp dụng

| Pattern openclaw                        | Áp dụng bot                                     |
| --------------------------------------- | ----------------------------------------------- |
| `createZalo` + `loginQR`                | Login QR lần đầu, scan bằng app Zalo            |
| `login({imei,cookie,userAgent})`        | Restore session sau restart                     |
| `api.listener.on('message')`            | Nhận inbound (persistent socket, KHÔNG webhook) |
| `api.sendMessage(text, threadId, type)` | Gửi reply                                       |
| Chunk ~2000 chars                       | `chunk.ts`                                      |
| Credentials persist file                | `credentials/` (best-effort)                    |
| dmPolicy allowlist/pairing              | Translate → 3-state model ở trên                |

## 10. Risks & mitigations

| Rủi ro                       | Severity | Mitigation                                                                         |
| ---------------------------- | -------- | ---------------------------------------------------------------------------------- |
| Tài khoản Zalo bị ban        | **CAO**  | Tài khoản phụ + SIM riêng; allowlist số; KHÔNG spam/broadcast; rate-limit outbound |
| Socket rớt, bot "chết im"    | Cao      | Watchdog reconnect (openclaw: 35s gap → reconnect); health check; alert            |
| Session Zalo hết hạn         | TB       | Detect login fail → re-login QR → alert admin                                      |
| Gemini hallucinate giá/tồn   | TB       | Tool-calling (query real-time) + system prompt cấm bịa số                          |
| Lộ đơn/nợ khách qua đoán SĐT | Cao      | Data cá nhân chỉ khi PAIRED; guest không có tool customer                          |
| Lộ giá/tồn cho đối thủ       | TB       | Allowlist access (guest vẫn cần được admin duyệt số)                               |
| Gemini cost / spam           | TB       | Rate-limit per zaloId; whitelist; max msg/day                                      |
| Giá/tồn sai do cache         | —        | Luôn query real-time, KHÔNG cache                                                  |
| Outbound > 2000 char         | Thấp     | chunk.ts                                                                           |

## 11. Success criteria (MVP)

- [ ] Bot đăng nhập Zalo QR, session persist qua restart.
- [ ] Guest nhắn hỏi giá SP → trả giá/tồn đúng (so khớp CRM).
- [ ] Guest hỏi "đơn của tôi" → bot hỏi SĐT → pair → trả đơn/nợ đúng.
- [ ] Paired nhắn lại sau 1h → tự nhận diện, không hỏi lại SĐT.
- [ ] Reply > 2000 char → tự chunk, không lỗi.
- [ ] Socket rớt → tự reconnect trong 60s.
- [ ] Allowlist hoạt động: số ngoài list bị từ chối.

## 12. Validation

- Test tool trực tiếp (unit): mỗi tool với Prisma test DB.
- Test E2E: 2 tài khoản Zalo (bot + test user) → nhấn các kịch bản guest/pairing/paired.
- So khớp số liệu bot trả vs CRM UI (giá, tồn, nợ) — phải khớp 100%.

## 13. Next steps

1. **`/ck:plan`** với context design này → implementation plan chi tiết (phases: env setup → adapter zca-js → schema+migration → tools → state machine → Gemini integration → E2E → deploy worker).
2. Tạo tài khoản Zalo phụ + SIM dedicated (user làm).
3. Lấy Gemini API key (dùng key CRM hoặc key riêng bot).

---

## Unresolved questions

1. **FAQ content** — chủ kho cần cung cấp nội dung FAQ thực (giờ giao, khu vực, bảo quản, đổi trả). Trưa boot sẽ là placeholder.
2. **Allowlist access** — guest có cần admin duyệt số trước khi nhắn, hay mở `open` để tiếp cận nhiều khách? (trade-off: an toàn vs tiếp cận). Default đề xuất: allowlist nhẹ.
3. **Gemini key** — dùng chung key với CRM hay key riêng cho bot (isolate cost/quota)?
4. **Repo** — worker service nằm trong cùng repo withly-crm (`src/zalo-bot/` + Procfile worker) hay repo riêng? Đề xuất: cùng repo, Procfile thêm `worker:`.
5. **Persist pairing map** — đủ dùng trường `Customer.zaloId`, hay cần bảng riêng cho nhiều-zalo-per-customer? Default: 1 trường (KISS).
6. **Ngôn ngữ system prompt** — tiếng Việt 100% (VN khách). Confirm.
