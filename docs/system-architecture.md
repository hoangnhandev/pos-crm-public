# System Architecture — NoelFoods CRM

CRM nội bộ 1 admin (chủ kho đông lạnh). TanStack Start (server fns) + Prisma + PostgreSQL (Dokku).

## Stack

- **Framework**: TanStack Start `@tanstack/react-start` (createServerFn, KHÔNG Express) + TanStack Router (file-based).
- **Build/Deploy**: bun + Vite + nitro (`node-server` preset) → `.output/server/index.mjs` → Dokku.
- **DB**: PostgreSQL + Prisma 7 (driver adapter `@prisma/adapter-pg`).
- **UI**: React 19 + Tailwind 4 + Radix UI + recharts + sonner. Font Be Vietnam Pro self-host (fontsource).
- **Auth**: argon2id (`@node-rs/argon2`) + sessions table + cookie HttpOnly+Secure+SameSite=Lax.

## Data flow — request bảo vệ

```mermaid
flowchart TD
    R[Client request] --> SSR[nitro node-server SSR]
    SSR --> RL[root beforeLoad]
    RL -->|/login, /health| SKIP[bỏ qua guard]
    RL -->|else| GS[getSession server fn]
    GS -->|user null| REDIR[redirect 307 → /login?redirect=path]
    GS -->|user OK| CTX[context: user]
    CTX --> ROUTE[route render]
    ROUTE --> FN[*.functions.ts server fn]
    FN --> AUTH[getCurrentUser - default-deny]
    AUTH --> SVC[*.server.ts service]
    SVC --> PRISMA[(Prisma + Postgres)]
```

## Auth model

- **Argon2id** (OWASP: memoryCost 64MB, timeCost 3, parallelism 2) qua `@node-rs/argon2` (chạy node prod, KHÔNG Bun.password).
- **Session**: token `crypto.randomBytes(32)` base64url, TTL 7 ngày (30 ngày nếu "ghi nhớ"), lưu bảng `Session`.
- **Rate-limit**: 5 lần/15ph per IP+username, lưu `LoginAttempt` (persistent).
- **Cookie**: `nf_session`, HttpOnly, Secure (prod), SameSite=Lax.
- **CSRF**: origin/Referer check + SameSite=Lax (bỏ double-submit).
- **Default-deny**: root `beforeLoad` guard + `getCurrentUser()` đầu mỗi server fn nhạy cảm.

## Domain (Phases 02-05)

### Phases 01-02

- **Product** (Hàng hóa): SKU, giá bán, giá vốn, đơn vị, emoji, `imageUrl?` (ảnh thật R2 prefix `products/`, nullable → fallback emoji).
- **InventoryMovement** (Tồn kho): append-only INSERT, tồn = `SUM(delta) GROUP BY productId`.
- **AuditLog**: append-only mọi action nhạy cảm.

### Phase 03: Customers, Orders & Invoices

- **Customer** (Khách hàng): + "Khách lẻ" default (seed, không xóa).
- **Order + OrderItem** (Đơn hàng):
  - Schema: `Order.discount` (optional), `OrderItem.costPriceSnapshot` (giá vốn tại thời điểm đặt).
  - Atomic `createOrder`: `$transaction` + `SELECT FOR UPDATE` product → validate stock → insert Order+Items → `InventoryMovement`(-qty) → `Invoice` gap-free → `AuditLog`.
  - Client gửi `{productId, qty}` → server snapshots price/cost (security).
  - Payment default `PAID` (nợ tracking Phase 04).
  - Cancel: soft delete `deletedAt` + restore stock (atomic tx).
- **Invoice** (Hóa đơn):
  - `Invoice.orderId` KHÔNG unique (1-to-many: credit note reference parent).
  - Gap-free numbering: `InvoiceSequence` + `SELECT FOR UPDATE` (single-row lock).
  - Void: `status = VOIDED`, immutable content.
  - Credit note: `type = CREDIT_NOTE`, `parentInvoiceId` required.
- **PDF**: A5 hóa đơn GTGT, pdfmake + Roboto font (Vietnamese diacritics OK).

### Phase 04: Money Flow & Reports

- **Transaction**: revenue/expense tracking, `TransactionType` enum.
- **Report fns** (HCM timezone):
  - `getDashboardSummary`: KPI cards (revenue, COGS, profit, debt, expenses).
  - `getPnL`: profit = revenue(after-discount ex-VAT) − COGS(qty×snapshot) − expenses.
  - `getRevenueByDay`: daily revenue line chart data.
  - `getExpensesByCategory`: expense pie chart data.
  - `getVatReport`: VAT summary.
  - `getOutstandingDebts`: unpaid orders + aging.
- **Dashboard**: recharts (LineChart, PieChart), staleTime 30s, manual refetch.

### Phase 05: Ops & Security

- **requireAdmin() guard**: Role check ADMIN-only fns (void, credit-note, user-role, audit-read).
- **AuditLog display**: Read-only UI (paginated + filter).
- **User role mgmt**: `getUser` / `updateUserRole` (admin.functions).
- **Backup**: GPG encrypted offsite (rclone cron), retention 30d.
- **Health check**: `/health` public (DB ping + uptime).

## Route data source (phased rollout mock → DB)

| Route                      | Nguồn dữ liệu                                                                                                             | Phase |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----- |
| `/login`                   | DB (argon2 + session)                                                                                                     | 01 ✅ |
| `/hang-hoa` (Hàng hóa)     | **DB** — server fns (`products.functions`) + `getStockLevels` merge, TanStack Query + mutation (create/update/deactivate) | 02 ✅ |
| `/ton-kho` (Tồn kho)       | **DB** — `getStockLevels` (compute-on-read) + `getProducts` merge, mutation `recordInitialStock`/`recordAdjustment`       | 02 ✅ |
| `/khach-hang` (Khách hàng) | **DB** — `customers.functions` CRUD + "Khách lẻ" default                                                                  | 03 ✅ |
| `/ban-hang` (POS)          | **DB** — atomic `createOrder` + draft localStorage (TTL 4h) + PDF invoice                                                 | 03 ✅ |
| `/don-hang` (Đơn hàng)     | **DB** — `orders.functions` list/cancel (restore stock atomic)                                                            | 03 ✅ |
| `/hoa-don` (Hóa đơn)       | **DB** — void/credit-note + PDF download + 1-to-many parent ref                                                           | 03 ✅ |
| `/dong-tien` (Dòng tiền)   | **DB** — transactions CRUD + P&L card + outstanding debts                                                                 | 04 ✅ |
| `/` (Dashboard)            | **DB** — KPI cards + revenue line + expense pie (recharts)                                                                | 04 ✅ |
| `/cai-dat` (Cài đặt)       | **DB** — audit log display (ADMIN-only) + user role mgmt                                                                  | 05 ✅ |

- `ProductDTO` **không** có field `stock` — tồn = `SUM(InventoryMovement.delta)` compute-on-read. Route merge `getStockLevels` + `getProducts` khi cần.
- Product soft-delete (`active=false`), KHÔNG hard delete. Movements append-only.
- `__root.tsx` mount `<Toaster richColors closeButton position="top-right" />` (sonner) — toast xác nhận mutation.

## Ops (Phase 05)

- Deploy: Dokku, `Procfile: web: node .output/server/index.mjs`.
- DB: Dokku Postgres link, `DATABASE_URL` env.
- Backup: `scripts/backup-db.sh` pg_dump gzip → Phase 05 GPG encrypt + cron.
- `/health`: public, DB ping + uptime (monitoring).
- Admin recovery: `scripts/reset-admin.ts` (Scenario #38).
- **Cron (Phase 06.1)**: KHÔNG `setInterval`/`node-cron` trong app (dyno restart + drift). Dokku external cron → HTTP `POST /api/cron/<job>` mỗi phút (`http://localhost:$PORT`). Auth = header `X-Cron-Token` (`CRON_TOKEN` env, constant-time `crypto.timingSafeEqual`, POST-only, GET→404). `pg_try_advisory_xact_lock` (xact-txn) chặn double-fire.

## External Integrations (Phase 06 — Marketing)

Admin `/dang-bai` tạo ảnh quảng cáo: **Gemini** (Nano Banana `gemini-3.1-flash-image`) sinh ảnh từ prompt + ảnh SP + template → preview (cổng duyệt) → **R2** upload (public URL persistent) → **Buffer** `createPost` (`shareNow`=đăng ngay | `customScheduled`=lên lịch) → Facebook Page. Fire-and-forget, KHÔNG DB/cron.

- Auth: `requireAdmin()` mọi server fn (STAFF chặn 403).
- Buffer schema thật (introspected): `assets:[{image:{url,thumbnailUrl,metadata}}]` + `metadata:{facebook:{type:"post"}}` (KHÔNG `assets.images[]` như docs cũ đoán).
- Gemini API v2.10.0: `ai.models.generateContent({ model, contents:{parts:[{text},{inlineData}]}, config:{responseModalities} })`. Output resize 1200×630 (`sharp`).
- **Withly LLM router** (`/v1/chat/completions`, model `withly_text`) — sinh caption + alt text VN (vision; auto-route text→gemini-3-flash, vision→glm-5-turbo). Gemini **chỉ** tạo ảnh.
- Secret (`GEMINI_API_KEY`/`BUFFER_API_KEY`/`R2_*`/`LLM_API_KEY`) chỉ `.env`, import `.server.ts`, KHÔNG log.
- R2 bucket `noelfoods-crm-ads` (APAC, public r2.dev — Buffer fetch server-side).
- **Ảnh SP + ad picker** (2026-06-28): `Product.imageUrl` (upload R2 prefix `products/`, cùng bucket). `uploadImage(b64, mime, prefix="ads"|"products")` DRY. Trang `/dang-bai` thêm `<Select>` SP → server fn `getProductAdImage` fetch R2 **nội bộ** → base64 auto-fill Dropzone + tên (tránh CORS browser `fetch` bytes; `<img src>` OK). `listProductsForAds` list active SP gọn `{id,name,imageUrl}`. Vẫn sửa ảnh/tên tay sau khi chọn.

## Auto-Daily-Post (Phase 06.1 — Automation)

Admin cấu hình schedule (channel/prompt/frequency DAILY|WEEKLY/days/times 1-4 slot) trong tab `/dang-bai` → **Dokku cron** gọi `POST /api/cron/auto-post` mỗi phút → tick query schedule đến giờ → **anti-dedup pick** SP (active + có ảnh + KHÔNG có run nào trong N ngày, mọi status — LRU) → tái dùng pipeline Gemini+R2+Buffer (DRY `generateAndPublishAd`) → ghi `AutoPostRun` + `AuditLog` → **Telegram** notify OK/fail/skip. Template mặc định chung (`AD_DEFAULT_TEMPLATE_URL` public asset HOẶC env `AUTO_POST_TEMPLATE_URL`).

- **2 model + 2 enum** (`prisma/schema.prisma`): `AutoPostSchedule` (`channelId, prompt, frequency, daysOfWeek Int[], times String[], active, nextDueAt, lastRunAt, createdBy`), `AutoPostRun` (`BigInt id, scheduleId Cascade, productId Int? nullable cho SKIPPED, status enum PENDING|SUCCESS|FAILED|SKIPPED, postId, imageUrl, error`). Index `[active,nextDueAt]`, `[scheduleId,createdAt]`, `[productId,createdAt]`.
- **Orphan-safe PENDING** (scenario #12): ghi `Run status=PENDING` TRƯỚC pipeline, finalize SUCCESS/FAILED sau. Crash giữa chừng → Run stuck PENDING (admin thấy + retry manual), KHÔNG orphan R2 vô hình.
- **Orchestration**: tick-level advisory lock (`auto-post-tick`, xact-txn bao trọn tick — 1 dyno serialize double-fire + cross-schedule). Toàn tick 1 for-loop tuần tự → dedup query loại SP có run (kể cả PENDING) → KHÔNG trùng. Pipeline chạy trong txn (Gemini 5-15s, hold connection — chấp nhận cho 1 admin).
- **Dedup**: `pickProductForAutoPost` raw SQL `NOT EXISTS (run trong N ngày, mọi status)` + LRU (`MAX(createdAt) NULLS FIRST`). `AUTO_POST_DEDUP_DAYS` default 14. Exclude mọi status = no auto-retry FAILED (admin retry manual).
- **Grace** (`AUTO_POST_GRACE_MIN` default 15): trễ quá 15ph KHÔNG fire (recompute next, tránh post bù quá khứ xa).
- **nextDueAt** compute `Asia/Ho_Chi_Minh` (UTC+7 cố định, no DST) — manual UTC arithmetic, KHÔNG `temporal-polyfill` (KISS). Tạo schedule → compute ngay.
- **DRY service**: `publishAdToBuffer` (Buffer-only, manual + auto share) + `generateAndPublishAd` (full auto: fetch ảnh SP + template → Gemini gen → R2 ads/ → LLM caption từ ảnh SP gốc → Buffer). `sanitizeError`/`maskSecrets` shared (regex `Bearer|key|token|secret|password|api[-_]?key`). `fetchImageAsBase64` shared (DRY manual + auto).
- **Telegram**: `sendTelegramMessage` best-effort (fetch sendMessage, timeout 10s, sanitize, cap 4096). Env optional — thiếu = skip notify (KHÔNG crash). Throttle "hết SP" 1/23h.
- **Kill-switch**: `toggleScheduleActive` (per schedule) + `pauseAllSchedules` (toàn bộ). Retry tạo Run mới (KHÔNG update) — guard chặn nếu PENDING in-flight 5ph (F3 double-post).
- **Auth**: schedule mutation fns `requireAdmin()` (STAFF 403). Cron endpoint = `CRON_TOKEN` only (no session). Max 3 active schedules.
- **Env mới**: `CRON_TOKEN`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `AUTO_POST_TEMPLATE_URL` (optional), `AUTO_POST_DEDUP_DAYS`, `AUTO_POST_GRACE_MIN`, `AUTO_POST_DRY_RUN`. Deploy blocker: tạo Telegram bot (@BotFather) + `CRON_TOKEN` random + `dokku cron:add`.

## Facebook Messenger CSKH Bot (Phase 06.2 — Bot)

Bot CSKH **read-only** trên kênh Messenger: khách nhắn Page → **webhook** (TanStack Server Route `src/routes/webhook/facebook-messenger.ts`, KHÔNG server fn — public, HMAC verify thay auth) → **Withly LLM tool-calling** query Prisma real-time → reply. Auth PII = SĐT (**3-state GUEST/PAIRING/PAIRED**). KHÔNG tạo đơn (YAGNI). Plan `plans/20260628-1042-facebook-cskh-bot/`.

- **Core `src/bot/` channel-agnostic** (DRY cho Zalo bot sau): `channel-adapter.ts` (interface `ChannelAdapter` + `InboundMessage`), `config.ts` (env validated + boot assert secret), `state/user-state.ts` (resolve 3-state qua `Customer.facebookPsid` persisted + in-memory PAIRING TTL), `state/pairing.ts` (`pairByPhone` idempotent `$transaction WHERE IS NULL`), `llm/withly-llm.ts` (tool-calling loop, probe PASS), `llm/tools.ts` (`getToolsForState` gate + `dispatchTool`), `llm/prompt.ts` (system prompt VN + catalog names), `tools/*.ts` (5 tools read-only), `convo-memory.ts` (ring buffer ephemeral), `rate-limit.ts`, `log-mask.ts` (`maskPii`/`logBot`), `channel-registry.ts`, `index.ts` (`processMessage` orchestrator + `initBot`).
- **Channel FB**: `src/channels/facebook-messenger.adapter.ts` (impl `ChannelAdapter`, webhook-driven), `src/server/messenger-api.server.ts` (`verifySignature` HMAC-SHA256 constant-time, `sendText` Authorization Bearer, `isWithin24h`), `src/server/fb-dedupe.server.ts` (mid TTL+cap).
- **3-state**: GUEST (2 tool: search/faq) → nhắn "đơn của tôi" (LLM marker `[NEEDS_PAIRING]`) → PAIRING (hỏi SĐT) → `pairByPhone` match `phone` (filter `!= ""`) → PAIRED (5 tool: +customer/orders/debt). Tool gate check `ctx.state` (KHÔNG tin tool list LLM).
- **App Review (code)**: `src/routes/chinh-sach-bao-mat.tsx` (privacy policy public VN, `/chinh-sach-bao-mat` trong `__root.tsx` auth-skip), `src/routes/facebook/data-deletion.ts` (Server Route POST `signed_request` → null `facebookPsid` revoke → `{url, confirmation_code}`), `src/server/fb-signed-request.server.ts`.
- **Security highlights**: SĐT server-side only (tool DTO `{customerId,name,tag}` KHÔNG raw phone, Withly = data processor). HMAC raw body byte-exact (bug fix hex decode). Rate-limit pairing 3/15p + AuditLog. 24h window guard trước mỗi send. PII redact `clearHistory` khi PAIRED→GUEST. `maskPii` mọi log sink. Boot assert `FB_APP_SECRET`/`FB_PAGE_ACCESS_TOKEN`/`FB_VERIFY_TOKEN` non-empty khi `FB_BOT_ENABLED=true` (KHÔNG env-skip).
- **Schema**: `Customer.facebookPsid String? @unique` + `Customer.zaloId String? @unique` + `@@index([facebookPsid])`. Migration `20260628112400_add_customer_channel_ids`.
- **Env mới**: `FB_BOT_ENABLED` (default false), `FB_VERIFY_TOKEN`, `FB_APP_SECRET`, `FB_PAGE_ACCESS_TOKEN`, `FB_GRAPH_API_VERSION` (pin v23.0), `FB_BOT_RATE_LIMIT`, `FB_CONVO_TTL_MIN`, `FB_PAIRING_RATE_LIMIT`, `APP_URL`. Deploy blocker: FB Business App + Page Access Token + App Review (`pages_messaging`+`pages_manage_metadata`) + screencast. Guides: `docs/bot-app-review-checklist.md`, `docs/bot-test-checklist.md`.
- **Note**: in-memory convo/pairing Map **KHÔNG share** FB web container + Zalo worker container sau — Zalo cần Redis/DB store (refactor khi đến, YAGNI MVP).
