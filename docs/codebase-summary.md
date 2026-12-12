# Codebase Summary — NoelFoods CRM

## Overview

TanStack Start CRM (1 admin) — full-stack server fns + Prisma + PostgreSQL. Production-ready after Phases 00-05.

## Tech Stack

- **Framework**: TanStack Start `@tanstack/react-start@^1.168.26` + TanStack Router
- **Runtime**: bun + Vite + nitro `3.0.260603-beta` (Node-server preset)
- **DB**: PostgreSQL + Prisma 7 (`@prisma/adapter-pg`)
- **UI**: React 19 + Tailwind 4 + Radix UI + recharts + sonner
- **Auth**: argon2id (`@node-rs/argon2`) + sessions table
- **PDF**: pdfmake (UTF-8 Vietnamese)

## Directory Structure

```
src/
├── routes/              # File-based routes (TanStack Router)
│   ├── __root.tsx       # Root layout + Toaster
│   ├── login.tsx        # Auth page
│   ├── index.tsx        # Dashboard (Phase 04)
│   ├── hang-hoa.tsx     # Products (Phase 02)
│   ├── ton-kho.tsx      # Inventory (Phase 02)
│   ├── khach-hang.tsx   # Customers (Phase 03)
│   ├── ban-hang.tsx     # POS (Phase 03)
│   ├── don-hang.tsx     # Orders (Phase 03)
│   ├── hoa-don.tsx      # Invoices (Phase 03)
│   ├── dong-tien.tsx    # Transactions (Phase 04)
│   └── cai-dat.tsx      # Settings (Phase 05)
├── lib/                 # Client utils + shared types
│   ├── *.functions.ts   # createServerFn (client-callable)
│   ├── *.server.ts      # Server-only (shaken from client)
│   └── types.ts         # JsonValue, DTOs
├── server/              # Infra server (auth, db, services)
│   ├── db.server.ts     # Prisma singleton
│   ├── auth-service.server.ts    # getCurrentUser, requireAdmin, sessions
│   ├── audit-service.server.ts   # logAudit
│   └── *.server.ts      # Domain services
├── components/          # UI components
│   ├── products/        # Product components
│   ├── inventory/       # Inventory components
│   ├── charts/          # recharts wrappers (Phase 04)
│   └── admin/           # Admin components (Phase 05)
└── hooks/               # Custom React hooks

prisma/                  # Schema + migrations + seed
scripts/                 # Backup, restore, alert, health-check
docs/                    # Documentation
```

## Phase 01-02 File Inventory

### Routes

- `routes/__root.tsx` — Root layout + Toaster mount
- `routes/login.tsx` — Auth page (argon2id + session)

### Server Functions

- `lib/auth.functions.ts` — login, getSession, logout
- `lib/products.functions.ts` — Product CRUD
- `lib/inventory.functions.ts` — Stock levels + movements
- `lib/catalog.functions.ts` — Category + Unit CRUD (create/update/deactivate/activate) + manageable getters

### Services

- `server/db.server.ts` — Prisma singleton
- `server/auth-service.server.ts` — getCurrentUser, sessions, rate-limit
- `server/audit-service.server.ts` — logAudit
- `server/catalog-service.server.ts` — countActiveProductsByCatalog (referential integrity)

### Components

- `components/products/product-form-dialog.tsx`
- `components/inventory/movement-dialog.tsx`
- `components/catalog/catalog-manage-dialog.tsx` — Dialog "Quản lý danh mục" (Tabs Category/Unit)
- `components/catalog/catalog-entity-panel.tsx` — list + inline add/edit + deactivate/activate (DRY, dùng cho cả 2)

### Migrations

- `prisma/migrations/*/init_auth/` — User, Session, LoginAttempt, AuditLog
- `prisma/migrations/*/add_products_inventory/` — Product, Category, Unit, InventoryMovement

## Phase 03 File Inventory (Customers, Orders, Invoices)

### Routes

- `routes/khach-hang.tsx` — Customer CRUD (list + create + edit + deactivate)
- `routes/ban-hang.tsx` — POS (loader + createOrder mutation + draft localStorage + PDF)
- `routes/don-hang.tsx` — Orders list + cancel action
- `routes/hoa-don.tsx` — Invoice list + void/credit-note + PDF download

### Server Functions

- `lib/customers.functions.ts` — getCustomers, getCustomer, createCustomer, updateCustomer, deactivateCustomer
- `lib/orders.functions.ts` — getOrders, getOrder, cancelOrder
- `lib/pos.functions.ts` — createOrder (atomic: $tx + FOR UPDATE + stock check)
- `lib/invoices.functions.ts` — voidInvoice, createCreditNote, getInvoices, getInvoice

### Services

- `server/customer-service.server.ts` — normalizePhone, checkDuplicatePhone
- `server/order-service.server.ts` — computeOrderTotals
- `server/invoice-service.server.ts` — generateGapFreeInvoiceNumber (FOR UPDATE)
- `server/inventory-service.server.ts` — computeStockAtTx (tx-time snapshot)

### Shared Client-Safe

- `lib/order-totals.ts` — computeSubtotal, computeVat, computeTotal
- `lib/phone.ts` — normalizeVietnamesePhone
- `lib/pdf-invoice.ts` — pdfmake A5 invoice (Vietnamese diacritics)
- `lib/pdfmake-shims.d.ts` — pdfmake type stubs

### Components

- `components/customers/customer-form-dialog.tsx`
- `components/orders/order-cancel-dialog.tsx`
- `components/invoices/invoice-action-menu.tsx`

### Migrations

- `prisma/migrations/*/customers_orders_invoices/` — Customer, Order, OrderItem, Invoice, InvoiceSequence, enums

### Deleted Files

- `lib/mock-orders.ts` — Mock order data (replaced with DB)
- `lib/mock-products.ts` — Mock product data (replaced with DB)

## Phase 04 File Inventory (Dashboard & Money Flow)

### Routes

- `routes/index.tsx` — Dashboard (KPI cards + charts + period selector + manual refetch)
- `routes/dong-tien.tsx` — Transactions CRUD + P&L card + outstanding debts

### Server Functions

- `lib/transactions.functions.ts` — getTransactions, getTransaction, createTransaction, updateTransaction, deleteTransaction
- `lib/reports.functions.ts` — getDashboardSummary, getPnL, getRevenueByDay, getExpensesByCategory, getVatReport, getOutstandingDebts

### Services

- `server/report-service.server.ts` — computePnL, toTransactionDTO, date range utils (HCM timezone)

### Components

- `components/charts/revenue-line-chart.tsx` — recharts LineChart (daily revenue)
- `components/charts/expense-pie-chart.tsx` — recharts PieChart (expense by category)
- `components/dashboard/kpi-card.tsx` — Stat card (revenue, profit, debt, etc.)
- `components/dashboard/period-selector.tsx` — 7/30 day period toggle

### Shared Utils

- `lib/format.ts` — formatDateVi, formatDateTimeVi (Asia/Ho_Chi_Minh)

### Migrations

- `prisma/migrations/*/transactions_money_flow/` — Transaction, TransactionType

## Phase 05 File Inventory (Ops & Security)

### Routes

- `routes/cai-dat.tsx` — Settings (AuditLog display + user role mgmt)

### Server Functions

- `lib/admin.functions.ts` — getAuditLogs (paginated+filter), getUsers, updateUserRole

### Services (Updated)

- `server/auth-service.server.ts` — +requireAdmin() role guard

### Components

- `components/admin/audit-log-table.tsx` — Paginated audit log display
- `components/admin/user-table.tsx` — User list + role mgmt

### Scripts

- `scripts/backup-db.sh` — pg_dump → gzip → GPG encrypt → rclone offsite
- `scripts/restore-db.sh` — Decrypt + restore from backup
- `scripts/alert.sh` — Send alert via Resend
- `scripts/health-check.sh` — Check DB + uptime
- `scripts/reset-admin.ts` — Reset admin password (fixed count bug)

### Docs

- `docs/deploy-runbook.md` — Dokku deploy guide
- `docs/backup-runbook.md` — Backup + restore guide

## Phase 06 File Inventory (Marketing — Facebook Ad Generator)

AI sinh ảnh quảng cáo (Gemini Nano Banana) → upload Cloudflare R2 → đăng/lên lịch Facebook Page qua Buffer. **Không DB/cron** (fire-and-forget, ảnh R2 persistent). Admin-only (`requireAdmin`). Spike GATE đã pass (R2 URL Buffer fetch OK).

### Routes

- `src/routes/dang-bai.tsx` — `/dang-bai`, loader `listBufferChannels` (graceful khi Buffer misconfig), render form.

### Server Functions

- `src/lib/marketing.functions.ts` — `listBufferChannels` (GET) · `generateAdImage` (Gemini gen, preview) · `publishAdPost` (R2→Buffer, báo step fail `r2`|`buffer`). Tất cả `requireAdmin()`.

### Services (server-only `.server.ts`)

- `src/server/gemini-service.server.ts` — `generateAdImage` (`gemini-3.1-flash-image`, multimodal prompt + 2 ảnh) → resize output **1200×630** (`sharp`, cover crop). Chỉ tạo ảnh.
- `src/server/llm-service.server.ts` — `generateCaption` (caption + alt text VN) qua **Withly LLM router** (OpenAI-compatible, vision).
- `public/noel-foods-ads-product-template.png` — template mặc định 1200×630 (form tự load, user chỉ upload ảnh SP).
- `src/server/r2.service.server.ts` — `uploadImage` (S3-compatible PutObject, key uuid).
- `src/server/buffer-service.server.ts` — `getChannels` (filter facebook) · `createPost` (`shareNow` | `customScheduled`).

### Shared Client-Safe

- `src/lib/types.ts` — `ChannelDTO`, `AdImageDTO`, `PublishResult` (discriminated), `generateAdImageSchema`, `publishAdPostSchema`.

### Components

- `src/components/marketing/ad-generator-form.tsx` — state machine (idle/generating/preview/publishing), file→base64 (cap 8MB + MIME), preview, mode toggle, error per-step.
- `src/components/layout/app-shell.tsx` — NAV item `/dang-bai` (icon Megaphone).

### External Integrations

- **Gemini** (`@google/genai`) — `gemini-3.1-flash-image`, `ai.models.generateContent`, `responseModalities:['TEXT','IMAGE']`.
- **Cloudflare R2** (`@aws-sdk/client-s3`) — bucket `noelfoods-crm-ads`, public r2.dev.
- **Buffer GraphQL** (`graphql-request`) — `https://api.buffer.com`, Bearer PAT. Schema thật: `plans/reports/researcher-260627-2250-buffer-graphql-schema-actual.md`.

## Phase 06.1 File Inventory (Auto-Daily-Post — Cron + Telegram)

Tự động đăng FB hằng ngày: Dokku external cron → `POST /api/cron/auto-post` mỗi phút → tick query schedule → dedup pick SP → pipeline Gemini+R2+Buffer (DRY) → Run + AuditLog → Telegram. Chi tiết `docs/system-architecture.md` §Auto-Daily-Post.

### Routes

- `src/routes/api.cron.auto-post.ts` — `POST /api/cron/auto-post` (TanStack `createFileRoute({server:{handlers:{POST}}})`). Auth X-Cron-Token + advisory lock + tick. GET→404.
- `src/routes/dang-bai.tsx` — thêm `<Tabs>`: "Đăng thủ công" (`AdGeneratorForm`) | "Tự động hằng ngày" (`AutoPostTab`).

### Server Functions

- `src/lib/auto-post.functions.ts` — 8 fns (listSchedules/create/update/delete/toggleScheduleActive/pauseAllSchedules/listRuns/retryRun). Tất cả `requireAdmin()`. Max 3 active. Retry guard PENDING in-flight.

### Services (server-only)

- `src/server/auto-post-service.server.ts` — `publishAdToBuffer` (Buffer-only shared) · `generateAndPublishAd` (auto pipeline: fetch ảnh SP + template → Gemini → R2 ads/ → LLM caption → Buffer).
- `src/server/auto-post-scheduler.server.ts` — `runAutoPostTick(tx)` (orphan-safe PENDING + dedup + nextDueAt + Telegram) · `pickProductForAutoPost` (LRU dedup raw SQL) · `computeNextDueAt` (Asia/Ho_Chi_Minh UTC+7).
- `src/server/cron-auth.server.ts` — `verifyCronToken` (constant-time) · `safeEqual`.
- `src/server/advisory-lock.server.ts` — `withAdvisoryLock(jobName, fn(tx))` (`pg_try_advisory_xact_lock` bigint) · `hashJobKey`.
- `src/server/telegram-service.server.ts` — `sendTelegramMessage` (best-effort, sanitize, 10s timeout) · `isTelegramConfigured`.
- `src/server/sanitize-error.server.ts` — `maskSecrets` · `sanitizeError` (regex `Bearer|key|token|secret|password|api[-_]?key`). Thay private `sanitize` marketing.
- `src/server/image-fetch.server.ts` — `fetchImageAsBase64` (URL→b64+mime, DRY manual + auto).

### Shared Client-Safe

- `src/lib/types.ts` — `scheduleInputSchema` (zod strict: times HH:mm 1-4, WEEKLY cần days, prompt 10-2000), `ScheduleDTO`, `AutoPostRunDTO`, `AutoPostRunStatus`.

### Components

- `src/components/marketing/auto-post-tab.tsx` — schedule list + kill-switch (Switch) + pause-all + form + history.
- `src/components/marketing/auto-post-schedule-form.tsx` — create/edit (channel Select, prompt Textarea, frequency RadioGroup, daysOfWeek Checkbox grid, times Input type=time max 4).
- `src/components/marketing/auto-post-run-history.tsx` — table Run (status Badge) + retry FAILED/SKIPPED.

### Schema

- `prisma/schema.prisma` — `AutoPostSchedule` + `AutoPostRun` (BigInt) + 2 enum. `Product.runs` back-relation. Migration `20260628040614_add_auto_post`.

### Tests

- `src/server/__tests__/sanitize-error.test.ts` · `compute-next-due-at.test.ts` · `auto-post-scheduler.integration.test.ts` · `src/lib/__tests__/schedule-input.test.ts` (23/23 pass, `bun test`).

### External Integrations

- **Dokku cron** — external HTTP, không setInterval/node-cron.
- **Telegram Bot API** — `api.telegram.org/bot<token>/sendMessage`, optional env.

## Database Schema Highlights

### Core Tables

- `User` — Admin users (role: ADMIN/STAFF)
- `Session` — Auth sessions (TTL 7d, 30d if "remember")
- `LoginAttempt` — Rate-limit tracking (5 per 15min)
- `AuditLog` — Append-only audit trail

### Domain Tables (Phase 02)

- `Product` — SKU, price, cost, unit, category, active (soft-delete)
- `Category` — Product categories
- `Unit` — Units of measure
- `InventoryMovement` — Append-only stock changes (delta)

### Domain Tables (Phase 03)

- `Customer` — Name, phone, address, "Khách lẻ" default
- `Order` — Customer, status, payment, discount, total, notes
- `OrderItem` — Order items (costPriceSnapshot, price, qty)
- `Invoice` — Immutable invoices (gap-free, void, credit-note)
- `InvoiceSequence` — Single-row counter (FOR UPDATE)

### Domain Tables (Phase 04)

- `Transaction` — Money flow (type: revenue/expense, amount, category)

## Key Patterns

### Server Function Pattern

```typescript
// lib/*.functions.ts
export const myFn = createServerFn()
  .validator(z.schema())
  .handler(async ({ data }) => {
    const user = await getCurrentUser(); // default-deny
    // ...business logic
    return { result }; // MUST be TanStack-serializable (JsonValue)
  });
```

### Require Admin Pattern

```typescript
// For admin-only fns
const admin = await requireAdmin(); // throws if not ADMIN
```

### Atomic Transaction Pattern

```typescript
// Phase 03 createOrder
await prisma.$transaction(async (tx) => {
  // SELECT FOR UPDATE product
  const product = await tx.product.findUnique({ ... });
  // Validate stock
  // Insert Order + OrderItems
  // Insert InventoryMovement(-qty)
  // Insert Invoice (gap-free)
  // Insert AuditLog
});
```

### Gap-Free Invoice Pattern

```typescript
// Phase 05 invoice-service
await prisma.$transaction(async (tx) => {
  const seq = await tx.invoiceSequence.update({
    where: { id: 1 },
    data: { lastNumber: { increment: 1 } },
  });
  const invoiceNumber = `HD${String(seq.lastNumber).padStart(6, "0")}`;
  // Create invoice with invoiceNumber
});
```

## Deployment

- **Build**: `bun run build` → `.output/server/index.mjs`
- **Run**: `node .output/server/index.mjs` (Dokku Procfile: `web: node .output/server/index.mjs`)
- **Health**: `curl /health` → 200 (DB ping + uptime)
- **Backup**: cron + `scripts/backup-db.sh` → GPG → rclone offsite

## Development

- **Typecheck**: `bunx tsc --noEmit`
- **Build**: `bun run build`
- **Migrate**: `bun run db:migrate:dev`
- **Seed**: `bun run db:seed`
- **Lint**: `bunx eslint`
