# Project Changelog — NoelFoods CRM

## [2026-07-09] — feat: Cho phép sửa đơn giá sản phẩm trực tiếp khi bán hàng (POS)

### Added
- **Sửa đơn giá bán lẻ (POS)**: Thêm ô nhập số cho phép ghi đè đơn giá (`price` optional) của từng mặt hàng trực tiếp trong bảng giỏ hàng POS.
- **Khôi phục nháp giỏ hàng**: Hỗ trợ lưu trữ đơn giá ghi đè vào trạng thái nháp (`DraftState` trong `localStorage`) để tự động khôi phục khi tải lại trang.
- **UI/UX hỗ trợ**: Hiển thị đơn giá tùy chỉnh bằng màu cam nổi bật kèm nút khôi phục nhanh về đơn giá niêm yết ban đầu khi đơn giá bị sửa đổi.
- **Server POS & Audit Log**: Cập nhật hàm server `createOrder` để sử dụng đơn giá bán tùy chỉnh và Zod validation schema. Hệ thống tự động ghi nhận danh sách đơn giá tùy chỉnh cùng cờ cảnh báo dưới giá vốn vào trường `meta.priceOverrides` của `AuditLog` để phục vụ hậu kiểm.

### Refactored
- **Modularization**: Tách các component con từ `ban-hang.tsx` sang thư mục riêng [src/components/pos/](file:///home/hoangnhandev/my-project/personal/withly-crm/src/components/pos/) gồm: `POSCustomerSelector`, `POSProductCard`, `QtyStepper`.

## [2026-06-28] — feat: Facebook Messenger CSKH Bot (read-only, LLM tool-calling)

### Added

- **FB Messenger CSKH Bot** — khách nhắn Page → webhook (TanStack Server Route, KHÔNG server fn) → Withly LLM tool-calling query CRM real-time → reply. Auth PII = SĐT (3-state GUEST/PAIRING/PAIRED). Read-only (tra cứu + tư vấn, KHÔNG tạo đơn — YAGNI). Core `src/bot/` **channel-agnostic** (DRY cho Zalo bot sau — plan `20260628-0020-zalo-customer-care-bot` bị unblock).
- **Schema**: `Customer.facebookPsid` + `Customer.zaloId` (opaque IDs, `@unique` + `@@index([facebookPsid])`). Migration `20260628112400_add_customer_channel_ids`.
- **Core `src/bot/`**: 3-state resolver (`state/user-state.ts`), pairing (`state/pairing.ts`), Withly client tool-calling loop (`llm/withly-llm.ts`, **probe PASS**), 5 tools (`searchProducts`, `getFaq`, `getCustomerProfile`, `getActiveOrders`, `getOutstandingDebt`) + `llm/tools.ts` state-gate, system prompt VN (`llm/prompt.ts`), `convo-memory.ts` ring buffer, `rate-limit.ts`, `log-mask.ts`, `channel-registry.ts`, orchestrator `index.ts` (processMessage + initBot). `initBot()` wire qua side-effect trong webhook route (start.ts isomorphic → import-protection chặn prisma).
- **Channel**: `src/channels/facebook-messenger.adapter.ts` (impl `ChannelAdapter`) + `src/routes/webhook/facebook-messenger.ts` (GET verify constant-time + POST HMAC). `server/messenger-api.server.ts` (`verifySignature` HMAC + `sendText` Bearer + `isWithin24h`), `server/fb-dedupe.server.ts` (mid TTL+cap).
- **App Review (code)**: `src/routes/chinh-sach-bao-mat.tsx` (privacy policy public VN), `src/routes/facebook/data-deletion.ts` (signed_request → null PSID revoke), `server/fb-signed-request.server.ts`. `/chinh-sach-bao-mat` thêm vào `__root.tsx` auth-skip list.

### Security

- **[R1-arch]** Withly tool-calling probe PASS (gate). **[R1-sec]** `pairByPhone` `validatePhone` + filter `phone != ""` (KHÔNG match khách default empty phone). **[R3-sec]** rate-limit pairing 3/15p per PSID + AuditLog fail. **[R8-sec]** SĐT server-side only — `getCustomerProfile` trả DTO `{customerId,name,tag}` KHÔNG raw phone, Withly = data processor (KHÔNG "no sharing" — perjury nếu sai). **[R2-sec]** HMAC raw body byte-exact — **bug fix: hex decode** `Buffer.from(hex,"hex")` (sai `"utf8"` → all-webhook 401, #7.5). **[R4-sec]** boot assert secret non-empty + `verifySignature` reject empty. **[R9-sec]** Send API token Authorization header. **[R10-arch]** `getActiveOrders` WHERE `status=PROCESSING`, `getOutstandingDebt` WHERE `payment=DEBT` (PaymentStatus, tách paymentMethod). **[R2-arch]** `isWithin24h` guard trước mỗi send. **[R5-sec/R7-sec]** `clearHistory` PAIRED→GUEST transition + `maskPii`/`logBot` mask mọi sink. Money dùng `computeOrderTotals` → khớp CRM 100%.

### Deploy

- Env mới (`.env.example`): `FB_BOT_ENABLED` (default false), `FB_VERIFY_TOKEN`, `FB_APP_SECRET`, `FB_PAGE_ACCESS_TOKEN`, `FB_GRAPH_API_VERSION` (pin v23.0), `FB_BOT_RATE_LIMIT`, `FB_CONVO_TTL_MIN`, `FB_PAIRING_RATE_LIMIT`, `APP_URL`. Set `FB_BOT_ENABLED=true` + 3 secrets → deploy → restart (boot assert fail-fast). Migration `prisma migrate deploy` (cột nullable — an toàn prod). App Review guide: `docs/bot-app-review-checklist.md`. Manual E2E: `docs/bot-test-checklist.md`.

### Tests

- **54/54 pass** (`bun test`): helpers (chunk/mask/24h), messenger-api (HMAC R4-sec), tools-gate (GUEST 2/PAIRED 5 + dispatch reject), pairing (R1-sec/R3-sec/duplicate/idempotent — real DB), tools-db (R8-sec DTO/R10-arch — real DB). Smoke verify HMAC hex-roundtrip + parseSignedRequest round-trip.

## [2026-06-28] — feat: Tự động đăng FB hằng ngày (cron + Gemini + Telegram)

### Added

- **Auto-Daily-Post (Phase 06.1)** — admin cấu hình schedule (channel/prompt/frequency DAILY|WEEKLY/days/times 1-4 slot) trong tab mới `/dang-bai` → Dokku external cron gọi `POST /api/cron/auto-post` mỗi phút → tick query schedule đến giờ → anti-dedup pick SP (LRU, KHÔNG lặp trong N ngày) → tái dùng pipeline Gemini+R2+Buffer → ghi `AutoPostRun` + `AuditLog` → **Telegram** notify OK/fail/skip.
- **Schema**: `AutoPostSchedule` + `AutoPostRun` (BigInt id) + enums `AutoPostFrequency` (DAILY/WEEKLY), `AutoPostRunStatus` (PENDING/SUCCESS/FAILED/SKIPPED). `AutoPostRun.productId Int?` nullable cho SKIPPED. Migration `20260628040614_add_auto_post`.
- **Cron infra**: `src/routes/api.cron.auto-post.ts` (TanStack Start `createFileRoute({server:{handlers:{POST}}})`), `cron-auth.server.ts` (CRON_TOKEN constant-time `crypto.timingSafeEqual`), `advisory-lock.server.ts` (`pg_try_advisory_xact_lock` bigint via `$queryRaw`). GET→404, POST-only, KHÔNG log token.
- **DRY service**: `auto-post-service.server.ts` (`publishAdToBuffer` shared + `generateAndPublishAd` auto pipeline), `telegram-service.server.ts` (best-effort notify, sanitize, 10s timeout), `sanitize-error.server.ts` (`maskSecrets`/`sanitizeError` regex — thay private `sanitize` marketing), `image-fetch.server.ts` (`fetchImageAsBase64` DRY manual + auto). Refactor `marketing.functions.ts publishAdPost` + `products.functions.ts getProductAdImage` dùng shared.
- **Scheduler**: `auto-post-scheduler.server.ts` — orphan-safe PENDING pattern (ghi trước pipeline), dedup LRU, `computeNextDueAt` Asia/Ho_Chi_Minh (UTC+7, no DST, manual arithmetic), grace 15min, throttle "hết SP" 1/23h.
- **UI**: tab "Tự động hằng ngày" trong `/dang-bai` — `auto-post-tab.tsx` (schedule list + kill-switch + pause-all), `auto-post-schedule-form.tsx` (CRUD zod strict), `auto-post-run-history.tsx` (history + retry). `auto-post.functions.ts` 8 fns `requireAdmin`. Max 3 active schedules. Retry guard PENDING in-flight (F3).
- **Tests**: `sanitize-error.test.ts` (6 regex mask), `compute-next-due-at.test.ts` (timezone), `schedule-input.test.ts` (zod reject/accept), `auto-post-scheduler.integration.test.ts` (dedup LRU + exclusion, real DB, cleanup). 23/23 pass.
- **Env mới**: `CRON_TOKEN`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `AUTO_POST_TEMPLATE_URL` (optional — fallback public asset), `AUTO_POST_DEDUP_DAYS` (14), `AUTO_POST_GRACE_MIN` (15), `AUTO_POST_DRY_RUN`.

### Security

- `CRON_TOKEN` env only, constant-time compare, KHÔNG log. Sanitize secret (regex `Bearer|key|token|secret|password|api[-_]?key`) trong Telegram msg + `Run.error` (scenario #49). `requireAdmin` mọi schedule mutation (STAFF 403). Advisory lock chặn double-fire.

### Deploy

- **Blocker**: tạo Telegram bot (@BotFather + chat_id), set `CRON_TOKEN` (`openssl rand -hex 32`), chạy `dokku cron:add crm "* * * * *" "curl -fsS -X POST http://localhost:\$PORT/api/cron/auto-post -H \"X-Cron-Token: \$CRON_TOKEN\""`. Migration `prisma migrate deploy`.

## [2026-06-28] — feat: Ảnh sản phẩm (R2) + Chọn SP ở trang đăng bài

### Added

- **Product `imageUrl`** (nullable) — upload ảnh thật sản phẩm ở form Hàng hóa, lưu **R2** (prefix `products/`, cùng bucket `noelfoods-crm-ads`). null → fallback emoji. Migration `20260627184733_add_product_image_url` (cột nullable, an toàn prod `prisma migrate deploy`).
- **R2 `uploadImage` prefix param** (`"ads"` mặc định backward-compat | `"products"`) — DRY cho 2 loại ảnh.
- **Product form** (`product-form-dialog`): field upload ảnh optional + thumbnail preview (chỉ thêm/đổi; KHÔNG xoá ảnh đã lưu — YAGNI follow-up). Submit gửi `imageB64`/`imageMime`, **server set URL** (không tin client); zod `superRefine` bắt `imageB64`↔`imageMime` đi cùng nhau.
- **`ProductThumb`** component dùng chung — thumbnail ảnh R2 hoặc fallback emoji (hang-hoa + POS ban-hang). `image-utils.ts` tách `validateImageFile`/`readImage`/`Img` (DRY catalog↔marketing).
- **Ad picker** (trang `/dang-bai`): `<Select>` SP đầu form → chọn auto-fill ảnh + tên. Server fns `listProductsForAds` (active SP gọn `{id,name,imageUrl}`) + `getProductAdImage` (server fetch R2 nội bộ → base64, **tránh CORS browser**). Vẫn sửa ảnh/tên tay sau khi chọn.

### Infrastructure

- Migration `add_product_image_url` (Prisma 7 — `prisma.config.ts` + `env("DATABASE_URL")`, KHÔNG auto-load `.env`). `tsc`/`build` (NODE_ENV=production) exit 0; lint sạch cho mọi file động (login.tsx pre-existing, ngoài scope); `/health` 200; `/hang-hoa`+`/dang-bai` 307 (auth redirect, không 500).
- Docs impact: minor (changelog + system-architecture `Product.imageUrl` + R2 prefix `products/` + ad picker fn).

### Notes

- Chọn SP không ảnh → vẫn fill tên (ảnh nhập thủ công, toast gợi ý nhẹ — KHÔNG block). Chọn "Nhập thủ công" → clear ảnh+tên.
- Flow tương tác đầy đủ (login→upload R2→chọn SP→Gemini gen→Buffer FB) = QA thủ công (cần admin creds + R2/Gemini/Buffer env).

## [2026-06-27] — feat: AI Ad Generator (Gemini ảnh + Withly text → R2 → Buffer Facebook)

### Added

- Marketing module — admin `/dang-bai` tạo ảnh quảng cáo bằng **Gemini Nano Banana** (`gemini-3.1-flash-image`), upload **Cloudflare R2**, đăng/lên lịch **Facebook Page qua Buffer**. Fire-and-forget (KHÔNG DB/cron).
- `src/server/gemini-service.server.ts` — `generateAdImage` (multimodal: prompt + ảnh SP + template → ảnh base64). Spike verified API v2.10.0 (`ai.models.generateContent` + `inlineData` + `responseModalities`). Resize output về đúng **1200×630** (Facebook OG) qua `sharp` (cover crop). Gemini **chỉ** tạo ảnh.
- `src/server/llm-service.server.ts` — `generateCaption` (caption + alt text VN) qua **Withly LLM router** (OpenAI-compatible `/v1/chat/completions`, model `withly_text`, vision). Auto-fill sau khi tạo ảnh + nút "Tạo caption AI". Router auto-route: text→gemini-3-flash, vision→glm-5-turbo.
- Template mặc định `public/noel-foods-ads-product-template.png` (1200×630, tối ưu từ 5.8MB→838KB) — form tự load, user chỉ cần upload ảnh SP (có thể thay template).
- `src/server/r2.service.server.ts` — `uploadImage` (S3 PutObject, key uuid, public URL persistent).
- `src/server/buffer-service.server.ts` — `getChannels` (filter facebook) + `createPost`. Schema thật introspected (KHÔNG `assets.images[]`; dùng `assets:[{image:{...}}]` + `metadata.facebook.type`).
- `src/lib/marketing.functions.ts` — 4 server fn (`listBufferChannels`/`generateAdImage`/`generateCaption`/`publishAdPost`), tất cả `requireAdmin()`, zod validator, báo step fail `r2`|`buffer`.
- `src/components/marketing/ad-generator-form.tsx` — state machine (idle/generating/preview/publishing), file→base64 (cap 8MB + MIME), preview, mode shareNow/customScheduled, template mặc định 1200×630, auto-sinh caption/alt text (Withly) + nút "Tạo caption AI".
- `src/routes/dang-bai.tsx` — route + loader (graceful khi Buffer misconfig, KHÔNG crash trang).
- `src/components/layout/app-shell.tsx` — NAV "Đăng bài" (icon Megaphone).
- `src/lib/types.ts` — `ChannelDTO`, `AdImageDTO`, `PublishResult` (discriminated), `generateAdImageSchema`, `publishAdPostSchema`.

### Infrastructure

- R2 bucket `noelfoods-crm-ads` (APAC, public r2.dev). 11 env: ảnh `GEMINI_API_KEY`/`R2_*`; đăng `BUFFER_*`; **text gen `LLM_API_KEY`/`LLM_BASE_URL`/`LLM_CHAT_MODEL`** (Withly router).
- Deps: `@google/genai`, `graphql-request`, `graphql`, `@aws-sdk/client-s3`, `sharp`.
- Spike GATE (R2→Buffer fetch) đã PASS (`postId=6a3ff79d…`, status=scheduled). `tsc`/`eslint`/`build` exit 0; `/health` smoke 200 (NODE_ENV=production).

### Notes

- Local `bun run build` auto-load `.env` (`NODE_ENV=development`) → emit `jsxDEV` (SSR 500). Build prod cần `NODE_ENV=production` (Dokku đã set đúng).
- Buffer rate-limit header `3000-in-30days` (đủ single-admin CRM).

---

## [2026-06-27] — fix: SKU suggestion sạch + Danh mục trước Mã SP (product form)

### Fixed

- **SKU suggestion sinh mã bẩn** — `suggestSku` lấy ký tự đầu mù quáng mỗi token sau `split(/\s+/)`, nên dấu ngoặc/dấu câu lọt vào mã: `"SGB ( Ô NGON )"` → `S(Ô21` (chứa `(` và dấu tiếng Việt `Ô`). Rewrite: map `Đ`/`đ` tay (U+0110 không decompose dưới NFD) + `normalize("NFD")` strip combining marks (U+0300–U+036F) + chỉ lấy `[A-Z]` đầu mỗi từ (bỏ token như `(`, `)`). Kết quả: `"SGB ( Ô NGON )"` → `SON21`, `"Đồ uống"` → `DU21`, `"Cá viên"` → `CV21`. Verified 8/8 case.

### Changed

- `src/components/products/product-form-dialog.tsx`: đảo thứ tự field — "Danh mục" (full-width) lên trước grid `[Mã SP | Đơn vị]`. Chọn danh mục → mã SP được gợi ý tự động ở trường ngay bên dưới → UX mượt, đúng subtitle "Mã SP sẽ được gợi ý tự động".

---

## [2026-06-27] — fix: Customer tag persistence + P&L auto-refresh (2 bugs)

### Fixed

- **BUG-1** — Customer tag không persist trong DB (chỉ suy đoán từ tên "Khách lẻ" → tag `le`, còn lại `thuong`). Thêm `CustomerTag` enum (`VIP`/`THUONG`/`LE`) + field `tag` vào Customer model (migration `20260627044224_add_customer_tag`). UI giờ đọc tag trực tiếp từ DTO (hiển thị + edit).
- **BUG-2** — P&L report không auto-refresh sau khi CRUD giao dịch. Thêm query-key prefix `qk.pnlAll` → transaction mutations (create/update/delete) invalidate toàn bộ P&L queries (mọi range) → dashboard tự cập nhật.

### Changed

- `prisma/schema.prisma`: +`CustomerTag` enum + `tag` field (default `THUONG`)
- `src/lib/query-keys.ts`: +`pnlAll` prefix
- `src/routes/khach-hang.tsx`: `dtoToView` dùng `c.tag` thay vì regex name inference; `CustomerDialog` submit `tag`
- `src/routes/dong-tien.tsx`: transaction CRUD mutations thêm `qc.invalidateQueries({ queryKey: qk.pnlAll })`

### Migration

- `prisma/migrations/20260627044224_add_customer_tag/` — `CustomerTag` enum + `tag` field (default `THUONG`)

---

## [2026-06-27] — feat: Category & Unit CRUD (catalog management)

### Added

- `src/server/catalog-service.server.ts`: `countActiveProductsByCatalog(kind, id)` — referential integrity check
- `src/lib/catalog.functions.ts`: 8 server fns CRUD (create/update/deactivate/activate cho Category + Unit) + 2 "manageable" getters (`getManageableCategories`/`getManageableUnits`, trả ALL incl. inactive)
- `src/components/catalog/catalog-entity-panel.tsx`: list + inline add/edit + deactivate/activate (1 component dùng cho cả category & unit — DRY)
- `src/components/catalog/catalog-manage-dialog.tsx`: Dialog shell + Tabs (Danh mục / Đơn vị), tự fetch manageable data (`enabled: open`)
- `src/lib/types.ts`: `categoryInputSchema`/`Update`, `unitInputSchema`/`Update`
- `src/lib/query-keys.ts`: `categoriesAll`, `unitsAll` (manageable, tách khỏi active-only)

### Changed

- `src/routes/hang-hoa.tsx`: thêm useQuery cho categories/units (trước chỉ loaderData → invalidate không refresh); thêm nút "Quản lý danh mục" mở dialog; ProductFormDialog dùng data từ useQuery

### Behavior

- Ẩn category/unit đang có product active tham chiếu → **CHẶN** + toast "Còn N sản phẩm đang dùng..."
- Soft-delete (`active=false`) + re-activate (restore); deactivate idempotent
- Sau mutation → invalidate `categories`/`categoriesAll`/`units`/`unitsAll`/`products` → dropdown + filter chip + tên category trên bảng SP tự refresh
- Auth: `getCurrentUser()` (nhất quán với product CRUD); logAudit mọi write action

### Notes

- **No migration** — bảng Category/Unit đã tồn tại đầy đủ field
- **Permission**: dùng `getCurrentUser()` (bất kỳ user đăng nhập) theo precedent product CRUD. Nếu muốn admin-only → đổi sang `requireAdmin()` ở 10 fns
- TOCTOU trên deactivate (count→update không atomic) chấp nhận cho CRM 1 admin (giống `deactivateProduct`)

### Tested

- code-review APPROVED (0 critical/major, 3 minor đã fix: logAudit no-op, activate 404 sạch, comment TOCTOU)
- tsc 0 err, vite build exit 0, eslint 0 err
- Runtime smoke: chưa chạy được (sandbox không có DB) — chỉ verify compile-time

---

## [2026-06-25] — feat: Logout UI (post-phase enhancement)

### Added

- `src/components/layout/user-menu.tsx`: user menu dropdown ở AppShell topbar — hiển thị username thật (qua `getSession`) + nút "Đăng xuất" gọi `logout()` server fn → clear cache + reload → `/login`

### Changed

- `app-shell.tsx`: thay avatar "Admin" hardcode bằng `<UserMenu />`
- `query-keys.ts`: thêm `session` query key

### Notes

- Backend (logout/revokeAllDevices/getSession server fns) đã có từ Phase 01 — chỉ thiếu UI, nay đã bổ sung
- **Follow-up (optional, low severity)**: `logout` server fn thiếu `checkCSRFOrigin` (CSRF ép logout) — code-reviewer flag, chưa fix

### Tested

- code-review APPROVED (0 critical), eslint 0 err, typecheck clean

---

## [2026-06-25] — Phases 03, 04, 05 Complete

### Added

- **Phase 03**:
  - Migration `customers_orders_invoices`: Customer, Order, OrderItem, Invoice, InvoiceSequence, enums
  - Server fns: `customers.functions.ts` (CRUD), `orders.functions.ts` (list/get/cancel), `pos.createOrder` (atomic), `invoices.functions.ts` (void/credit-note)
  - Services: customer-service, order-service, invoice-service (gap-free), inventory-service (+computeStockAtTx)
  - Routes: ban-hang (POS), don-hang, hoa-don, khach-hang
  - PDF: pdf-invoice.ts (pdfmake, A5 GTGT invoice, Vietnamese diacritics)
  - Shared: order-totals.ts, phone.ts (VN normalize)
  - Seed: "Khách lẻ" walk-in + 4 customers + 3 demo orders + transactions
- **Phase 04**:
  - Migration `transactions_money_flow`: Transaction, TransactionType
  - Server fns: `transactions.functions.ts` (CRUD), `reports.functions.ts` (6 report fns)
  - Service: report-service.server (computePnL, HCM timezone ranges)
  - Routes: index.tsx (dashboard), dong-tien.tsx
  - Components: revenue-line-chart, expense-pie-chart, kpi-card, period-selector
  - HCM timezone formatting (formatDateVi, formatDateTimeVi)
- **Phase 05**:
  - `requireAdmin()` role guard (auth-service.server)
  - `admin.functions.ts`: getAuditLogs (paginated+filter), getUsers, updateUserRole
  - Route: cai-dat.tsx (AuditLog display + user role mgmt)
  - Components: admin/audit-log-table, user-table
  - Scripts: backup-db.sh (GPG + offsite), restore-db.sh, alert.sh, health-check.sh
  - Docs: deploy-runbook.md, backup-runbook.md

### Changed

- **Phase 03**:
  - ban-hang route rewire: mock → DB (loader + Query + createOrder mutation + draft localStorage TTL 4h + PDF + toast + double-submit guard)
  - don-hang route: mock → DB (cancel action, restore stock atomic)
  - hoa-don route: mock → DB (void/credit/PDF + total column)
  - khach-hang route: mock → DB (CRUD + "Khách lẻ" default)
  - Deleted: mock-orders.ts, mock-products.ts
- **Phase 04**:
  - index.tsx: mock dashboard → DB (KPI cards + charts + period selector + staleTime 30s)
  - dong-tien.tsx: mock → DB (transactions CRUD + P&L card + debts)
- **Phase 05**:
  - reset-admin.ts: count bug fix

### Security

- **Phase 03**:
  - Atomic createOrder: `$transaction` + `SELECT FOR UPDATE` → no oversell (validated scenario #11)
  - costPriceSnapshot in OrderItem → immune to price changes (validated scenario #40)
  - Gap-free invoice: `InvoiceSequence` + `SELECT FOR UPDATE` (validated scenario #42)
  - Client sends {productId,qty} → server snapshots price/cost (security)
- **Phase 05**:
  - requireAdmin guard on voidInvoice, createCreditNote, deleteTransaction
  - AuditLog read-only display (ADMIN-only)
  - GPG encrypted backup + offsite transfer

### Fixed

- **Phase 03**:
  - Invoice 1-to-many: removed `@unique` from `Invoice.orderId` (credit notes need parent ref)
  - Phone normalization guard in customer-service
- **Phase 05**:
  - reset-admin.ts count bug (admin user check)

### Tested

- **Phase 03**: All scenario gates PASS (#6/#11/#23/#26/#40/#42/#43/#55/#57)
- **Phase 04**: Report math validated vs seeded data
- **Phase 05**: tsc 0 err, vite build exit 0, eslint 0 err

### Infrastructure

- **Phase 05**:
  - Dokku deploy scripted (Procfile: `web: node .output/server/index.mjs`)
  - Backup: pg_dump → gzip → GPG encrypt → rclone offsite + retention 30d
  - Health check: `/health` public (DB ping + uptime)
  - Alert: Resend email integration
  - **NOT executed**: Dokku VPS provision, GPG keys, cron (needs real VPS; flagged)

---

## [2026-06-24] — Phases 00, 01, 02 Complete

### Added

- **Phase 00**:
  - nitro `node-server` preset smoke test (GATE A pass)
  - Prisma 7 + `@prisma/adapter-pg` (driver adapter)
  - docker-compose Postgres 16 local
  - Migrations: `init_auth`, `add_audit_log`
  - Seed skeleton
  - Env/Procfile/backup script scaffolded
- **Phase 01**:
  - argon2id auth (`@node-rs/argon2`)
  - Sessions + rate-limit + CSRF origin check
  - Default-deny middleware (`getCurrentUser()`)
  - Root `beforeLoad` guard → `/login` redirect
  - `/health` public endpoint
  - Self-host font (fontsource)
  - CSP + security headers
  - `docs/code-standards.md` + `system-architecture.md`
  - reset-admin script
- **Phase 02**:
  - Migration: Product, Category, Unit, InventoryMovement
  - Server fns: products.functions, inventory.functions
  - Routes: hang-hoa.tsx, ton-kho.tsx
  - Components: product-form-dialog, movement-dialog
  - Stock levels compute-on-read (`getStockLevels`)
  - Seed: products + categories + units

### Changed

- **Phase 02**:
  - hang-hoa route: mock → DB (loader + Query + mutations + filter chips)
  - ton-kho route: mock → DB (stock levels + movements + orphan filter)
  - \_\_root.tsx: mounted `<Toaster />` (was defined but never rendered)

### Security

- **Phase 01**:
  - argon2id OWASP params (memoryCost 64MB, timeCost 3, parallelism 2)
  - Sessions table + HttpOnly+Secure+SameSite=Lax cookie
  - Rate-limit: 5 attempts/15min per IP+username
  - CSRF: origin/Referer check
  - Default-deny: every server fn calls getCurrentUser()
- **Phase 02**:
  - Money: Int VND (no float)
  - Inventory: append-only INSERT, compute-on-read
  - Product: soft-delete (active=false)

### Deviations

- **Phase 02**:
  - ProductDTO has NO `stock` → route merges getStockLevels (+1 query)
  - StockLevel has NO costPrice/category → ton-kho merges getProducts
  - Movement history drawer deferred to Phase 03

### Tested

- **Phase 00**: nitro node-server GATE A pass
- **Phase 01**: tsc 0 err, vite build exit 0, eslint 0 err
- **Phase 02**: tsc 0 err, vite build exit 0, eslint 0 err, code-review APPROVED
