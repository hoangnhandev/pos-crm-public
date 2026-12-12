---
title: "NoelFoods CRM — Implementation Plan v2"
description: "TanStack Start server fns + Prisma + PostgreSQL. 6 phases. Fit codebase thực tế (post-debate)."
status: in-progress
priority: P1
effort: 95h
branch: main
tags: [crm, inventory, pos, invoices, frozen-food, tanstack-start, prisma, postgresql]
created: 2026-06-25
supersedes: [260624-2343-noelfoods-crm]
---

## Overview

CRM nội bộ cho 1 admin (chủ kho đông lạnh NoelFoods). 10 routes UI đã scaffold (mock data), KHÔNG có backend thật. Plan này thay mock bằng server functions + Prisma + Postgres, thêm auth nghiêm (default-deny middleware), và hardening ops (Dokku deploy, backup). Post Multi-Persona Debate: verdict **CAUTION→GO** (giữ TanStack Start, cắt Express/double-submit/AuditLog-DB-role).

Input locked: `plans/260625-noelfoods-crm-brainstorm/brainstorm-summary.md`. Scenario gates: `plans/20260624-noelfoods-crm-brainstorm/scenario-report.md` (58 scenarios).

## Tech Stack (locked)

- **Framework**: TanStack Start `@tanstack/react-start@^1.168.26` (server functions `createServerFn`, KHÔNG Express) + TanStack Router `^1.170.16` (KHÔNG react-router-dom)
- **Runtime/Build**: bun + Vite + **nitro `3.0.260603-beta` PIN EXACT** (Node-server preset, KHÔNG Cloudflare)
- **DB**: PostgreSQL (Dokku) + **Prisma** (`@prisma/client`, singleton)
- **UI**: React `19.2.0`, Tailwind 4 (`@tailwindcss/vite`), Radix UI, recharts, sonner (toast). Self-host **Be Vietnam Pro** (Google Fonts leak IP).
- **PDF**: **pdfmake** (UTF-8 vi sẵn, thay jsPDF) — A5 hóa đơn GTGT
- **Auth**: `Bun.password.hash/verify` argon2id (built-in, KHÔNG bcrypt), sessions table, cookie HttpOnly+Secure+SameSite=Lax

## Global Constraints

- **Backend** = server functions trong `src/server/*.ts` (auth, products, orders, invoices, moneyflow, inventory, reports). `src/lib/` chỉ client utils + shared types.
- **Folder layout**: `src/{components,routes,lib,server,hooks}` + `prisma/` root + `scripts/` root (seed/backup) + `docs/`.
- **Money** = `Int` VND đồng (KHÔNG float) + CHECK > 0 ở DB. `costPriceSnapshot` trong OrderItem (immune đổi giá).
- **Tồn kho** = compute-on-read: `InventoryMovement` append-only (INSERT only, KHÔNG update/delete), tồn = `SUM(delta) GROUP BY productId` + `@@index([productId, createdAt])`.
- **Hóa đơn** = immutable + void + credit note + số liên tục gap-free (`InvoiceSequence` + `SELECT FOR UPDATE`).
- **POS** = route `ban-hang.tsx` FREEZE (không đổi workflow). Draft localStorage TTL 4h + refetch tồn kho real-time sau createOrder.
- **Auth** = default-deny middleware ở `start.ts` (`createMiddleware().server()`), whitelist chỉ `loginAdmin`. Router `beforeLoad` guard gọi `getSession()`. `__root.tsx` hiện check `isPublic` client-only → BỔ SUNG server-side guard.
- **createOrder** = atomic `prisma.$transaction` + `SELECT FOR UPDATE` product → Order + OrderItems + InventoryMovements(-qty) + Invoice + AuditLog. Tx NGẮN (validate trước, không await HTTP/email trong tx).
- **nitro beta** = pin exact + Phase 00 smoke test Node preset (GATE).
- **Code standards**: tuân thủ `docs/code-standards.md` (chưa tồn tại → Phase 01 tạo). Files <200 dòng, kebab-case file names.

## Phases

| Phase | Title                        | Status                                        | Effort | File                                                                             |
| ----- | ---------------------------- | --------------------------------------------- | ------ | -------------------------------------------------------------------------------- |
| 00    | Infra Bootstrap (GATE)       | ✅ done                                       | 8h     | [phase-00-infra-bootstrap.md](./phase-00-infra-bootstrap.md)                     |
| 01    | Setup, Auth & Security       | ✅ done                                       | 20h    | [phase-01-setup-auth-security.md](./phase-01-setup-auth-security.md)             |
| 02    | Products & Inventory         | ✅ done (history drawer deferred to Phase 03) | 16h    | [phase-02-products-inventory.md](./phase-02-products-inventory.md)               |
| 03    | Customers, Orders & Invoices | ✅ done                                       | 28h    | [phase-03-customers-orders-invoices.md](./phase-03-customers-orders-invoices.md) |
| 04    | Dashboard & Money Flow       | ✅ done                                       | 14h    | [phase-04-dashboard-money-flow.md](./phase-04-dashboard-money-flow.md)           |
| 05    | Ops & Reliability            | ✅ done                                       | 9h     | [phase-05-ops-reliability.md](./phase-05-ops-reliability.md)                     |

## Progress (session 2026-06-25)

- **Phase 00 ✅**: nitro `node-server` GATE A pass (build + `curl /login` 200). Prisma 7 + `@prisma/adapter-pg` (driver adapter, KHÔNG datasource url trong schema — dùng `prisma.config.ts`). docker-compose Postgres 16 local. Migrations `init_auth`, `add_audit_log`. Seed skeleton. Env/Procfile/backup script scaffolded.
- **Phase 01 ✅**: argon2id (`@node-rs/argon2` — KHÔNG `Bun.password` vì prod chạy node), sessions + rate-limit + CSRF origin + default-deny (`getCurrentUser()` đầu mỗi fn). Root `beforeLoad` guard → redirect `/login` (307 verified). `/health` public (200). Self-host font fontsource. CSP + security headers (verified). docs/code-standards.md + system-architecture.md. reset-admin script.
- **Phase 02 ✅**: backend (migration + server fns + seed — see prior) PLUS route rewire this session. `hang-hoa.tsx`: loader (getProducts+getCategories+getUnits+getStockLevels merge), useQuery, create/update/deactivate mutations (soft-delete), category filter chips + DB-driven category/unit selects, emoji picker, cost=0 warning. `ton-kho.tsx`: loader (getStockLevels+getProducts merge), recordInitialStock (Nhập) + recordAdjustment (Xuất, reason+note), orphan-row filter, single-pass summary stats. NEW: `src/components/products/product-form-dialog.tsx`, `src/components/inventory/movement-dialog.tsx`, `src/lib/stock-status.ts` (shared helper). `__root.tsx` mounted `<Toaster />` (was defined but never rendered → toasts silently broken globally). **Deviations**: (1) ProductDTO has NO `stock` → hang-hoa merges getStockLevels (+1 query) to preserve stock/status columns; (2) StockLevel has NO costPrice/category → ton-kho merges getProducts for "Tổng giá trị tồn" + category labels; (3) no restock-from-supplier fn → "Nhập" maps to recordInitialStock (Phase 03 adds proper receiving + MovementReason); (4) movement history drawer (getProductMovements) DEFERRED to Phase 03 — fn exists, not yet wired into UI. **Verified**: tsc 0 err, vite build exit 0, eslint 0 err, dual code-review APPROVED (Spec✅ Quality✅ 0 Critical, all 7 scenario gates pass).
- **Phase 03 ✅**: Migration `customers_orders_invoices` (Customer, Order+discount, OrderItem, Invoice, InvoiceSequence, enums). Server fns: customers CRUD, orders (getOrders/getOrder/cancelOrder), pos.createOrder (atomic $tx: SELECT FOR UPDATE → stock check → Order+Items(snapshot) → InventoryMovement(-qty) → Invoice gap-free → AuditLog), invoices (void/credit-note with parent-validation). Services: customer-service, order-service, invoice-service (gap-free FOR UPDATE), inventory-service (+computeStockAtTx). Shared client-safe: order-totals.ts, phone.ts (normalize VN). PDF: pdf-invoice.ts (pdfmake, bundled Roboto — Vietnamese diacritics render correctly #26; Be Vietnam Pro woff2-only → deferred). pdfmake-shims.d.ts. Routes: ban-hang (FREEZE data-layer rewire: loader+Query+createOrder mutation+draft TTL 4h+toast+PDF+double-submit guard), don-hang (cancel action), hoa-don (void/credit/PDF + total column), khach-hang (CRUD). Deleted mock-orders.ts + mock-products.ts. Seed: "Khách lẻ" walk-in + 4 customers + 3 demo orders + transactions. Tested: scenario gates #6/#11/#23/#26/#40/#42/#43/#55/#57 PASS (concurrent race → no oversell; snapshot immutable; gap-free). Code-reviewed: 0 Critical, 2 High (credit-note parent validation, phone guard normalization) + Mediums fixed. **Deviations**: `Invoice.orderId` is NOT `@unique` (1-to-many) — doc's `@unique` made credit notes impossible; fixed. **Decisions**: `discount` added to Order schema (FREEZE POS UX); createOrder defaults `payment=PAID` (DEBT tracking P04); client sends only {productId,qty} — server snapshots price/cost (security). Notes: server-side filter for orders/invoices is client-side (YAGNI, 1 admin); below-cost warning (#53) deferred.
- **Phase 04 ✅**: Migration `transactions_money_flow` (Transaction + TransactionType). Server fns: transactions CRUD; reports: getDashboardSummary, getPnL, getRevenueByDay, getExpensesByCategory, getVatReport, getOutstandingDebts. Service: report-service.server (computePnL pure + Asia/Ho_Chi_Minh UTC date ranges + toTransactionDTO). Routes: index.tsx (dashboard — 5 KPI cards + revenue line chart + expense pie + period selector 7/30d + manual refetch, staleTime 30s), dong-tien.tsx (transactions CRUD + P&L card w/ date range + outstanding debts). Components: charts/revenue-line-chart, charts/expense-pie-chart, dashboard/kpi-card, dashboard/period-selector. format.ts: + formatDateVi/formatDateTimeVi (Asia/Ho_Chi_Minh, #25). Report math validated vs seeded data (paid revenue 10.69M, COGS 8.23M, debt 1.92M, expenses 22.4M). **Decision**: revenue = after-discount ex-VAT; COGS = SUM(qty×costPriceSnapshot).
- **Phase 05 ✅**: `requireAdmin()` role-guard (auth-service.server) applied to voidInvoice, createCreditNote, deleteTransaction. admin.functions.ts: getAuditLogs (paginated+filter), getUsers, updateUserRole (all ADMIN-only). Routes: cai-dat.tsx (AuditLog read-only display + user role mgmt) + components/admin/audit-log-table, user-table. Scripts: backup-db.sh (pg_dump→gzip→GPG→rclone offsite+retention+fail-loud), restore-db.sh, alert.sh (Resend), health-check.sh. reset-admin.ts count bug fixed. Docs: deploy-runbook.md, backup-runbook.md. **Infra (Dokku deploy/GPG keys/cron/email)** scripted+documented — NOT executed (needs real VPS; flagged). Note: User.role ADMIN/STAFF exists; STAFF permission matrix is role-ready (1 admin now).

## CRITICAL DEVIATION (override Global Constraint)

TanStack Start `import-protection` block `**/server/**` trong client bundle. Do đó (xem `docs/code-standards.md`):

- **createServerFn** nằm ở `src/lib/*.functions.ts` (KHÔNG `src/server/`). TanStack strip handler khỏi client RPC stub.
- **Server infra** ở `src/server/*.server.ts` (db, services) — suffix `.server.ts` để environment-shaking strip khỏi client. Chỉ import trực tiếp khi nằm trong handler BODY (KHÔNG trong `.middleware()`/`.validator()` builder chain).
- **Auth** = `getCurrentUser()` ở đầu handler (default-deny), KHÔNG middleware-value (`.middleware([withAuth])` leak vì builder chain giữ trong stub).
- **Prisma 7**: datasource `url` KHÔNG trong schema → `prisma.config.ts` (migrate) + `PrismaPg` adapter (runtime).

## Key Dependencies

- `00 → 01→02→03→04→05` tuần tự (schema DB + auth là nền).
- 02 & 03 chia schema Prisma chung → 03 phải chạy sau 02 migrate (Order/OrderItem reference Product).
- 04 phụ thuộc 03 (revenue từ Order, COGS từ OrderItem.costPriceSnapshot).
- 05 độc lập về code nhưng deploy cần 01-04 done.

## Top Risks

1. **nitro 3.0 beta vỡ prod** (High) → Phase 00 smoke test Node preset + pin exact + Dokku rollback.
2. **Server fn không auth** (High) → default-deny middleware bắt buộc mọi fn trừ `loginAdmin`.
3. **MOCK creds + no cookie** (High) → Phase 01 argon2id + sessions table.
4. **`@lovable.dev/vite-tanstack-config` override nitro preset** (Med, unresolved Q) → test Phase 00; nếu chặn → eject config.
5. **PDF dấu tiếng Việt hỏng** (Med) → pdfmake VFS + test Phase 03.
6. **Race tồn kho concurrent** (Critical #11) → `$tx` + `SELECT FOR UPDATE`.
7. **Lovable sync còn active** (Med) → Phase 00 cut + disable `reportLovableError` prod.

## Unresolved (flag)

- Dokku Postgres share app khác? (pool sizing) → confirm Phase 00.
- `@lovable.dev/vite-tanstack-config` cho override nitro preset hay eject? → Phase 00 gate test.
- Dashboard refresh real-time hay manual? → chốt TanStack Query staleTime 30s (Phase 04).
