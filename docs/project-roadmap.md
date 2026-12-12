# Project Roadmap — NoelFoods CRM

## Overall Progress: 100% ✅ (Phases 00-05 Complete)

CRM nội bộ cho admin (chủ kho đông lạnh) — production-ready.

## Phases Overview

| Phase | Title                        | Status      | Progress | Dates      |
| ----- | ---------------------------- | ----------- | -------- | ---------- |
| 00    | Infra Bootstrap (GATE)       | ✅ Complete | 100%     | 2026-06-24 |
| 01    | Setup, Auth & Security       | ✅ Complete | 100%     | 2026-06-24 |
| 02    | Products & Inventory         | ✅ Complete | 100%     | 2026-06-25 |
| 03    | Customers, Orders & Invoices | ✅ Complete | 100%     | 2026-06-25 |
| 04    | Dashboard & Money Flow       | ✅ Complete | 100%     | 2026-06-25 |
| 05    | Ops & Reliability            | ✅ Complete | 100%     | 2026-06-25 |

## Phase Details

### Phase 00: Infra Bootstrap (GATE) ✅

**Status**: Complete
**Effort**: 8h
**Deliverables**:

- nitro `node-server` preset smoke test (GATE A pass)
- Prisma 7 + `@prisma/adapter-pg` (driver adapter)
- docker-compose Postgres 16 local
- Migrations: `init_auth`, `add_audit_log`
- Seed skeleton
- Env/Procfile/backup script scaffolded

### Phase 01: Setup, Auth & Security ✅

**Status**: Complete
**Effort**: 20h
**Deliverables**:

- argon2id auth (`@node-rs/argon2`)
- Sessions + rate-limit + CSRF origin check
- Default-deny middleware (`getCurrentUser()`)
- Root `beforeLoad` guard → `/login` redirect
- `/health` public endpoint
- Self-host font (fontsource)
- CSP + security headers
- `docs/code-standards.md` + `system-architecture.md`
- reset-admin script
- **[2026-06-25]** Logout UI: `user-menu.tsx` dropdown (topbar) — hiển thị username thật (`getSession`) + "Đăng xuất" gọi `logout()` server fn → `/login` (backend fns có sẵn Phase 01, chỉ thiếu UI)

### Phase 02: Products & Inventory ✅

**Status**: Complete
**Effort**: 16h
**Deliverables**:

- Backend: migration + server fns + seed
- Routes: `hang-hoa.tsx` (products CRUD), `ton-kho.tsx` (stock levels + movements)
- Components: product-form-dialog, movement-dialog
- `getStockLevels` compute-on-read merge
- Soft-delete product, append-only movements
- **Deviations**: ProductDTO has NO `stock` field (merge in route); movement history drawer deferred to Phase 03

### Phase 03: Customers, Orders & Invoices ✅

**Status**: Complete
**Effort**: 28h
**Deliverables**:

- Migration: `customers_orders_invoices`
- Server fns: customers CRUD, orders (get/cancel/atomic createOrder), invoices (void/credit-note)
- Services: customer-service, order-service, invoice-service (gap-free)
- Routes: `ban-hang` (POS rewire), `don-hang`, `hoa-don`, `khach-hang`
- PDF: pdfmake A5 invoice (Vietnamese diacritics OK)
- Seed: "Khách lẻ" walk-in + 4 customers + 3 demo orders
- **Deviations**: Invoice 1-to-many (not unique); `discount` added to Order; createOrder defaults PAID

### Phase 04: Dashboard & Money Flow ✅

**Status**: Complete
**Effort**: 14h
**Deliverables**:

- Migration: `transactions_money_flow`
- Server fns: transactions CRUD + 6 report fns
- Routes: `index.tsx` (dashboard), `dong-tien.tsx`
- Charts: recharts (LineChart, PieChart)
- HCM timezone formatting (Asia/Ho_Chi_Minh)
- Report math validated (revenue 10.69M, COGS 8.23M, debt 1.92M, expenses 22.4M)

### Phase 05: Ops & Reliability ✅

**Status**: Complete
**Effort**: 9h
**Deliverables**:

- `requireAdmin()` role guard on admin-only fns
- `admin.functions.ts`: audit logs (paginated), user role mgmt
- Route: `cai-dat.tsx` (AuditLog display + user mgmt)
- Scripts: backup-db.sh (GPG + offsite), restore-db.sh, alert.sh, health-check.sh
- Docs: `deploy-runbook.md`, `backup-runbook.md`
- reset-admin.ts bug fix
- **Infra**: Dokku/GPG/cron scripted+documented (NOT executed — needs real VPS)

## Next Steps (Future Enhancements)

- Be Vietnam Pro font self-host (deferred from Phase 03)
- Movement history drawer UI (Phase 03 fn exists, not wired)
- Below-cost warning (Scenario #53)
- STAFF role permission matrix (role-ready, 1 admin now)
- Dokku VPS provision + GPG keys + cron setup
- **[optional, low]** Add `checkCSRFOrigin` to `logout` server fn (CSRF-forced logout hardening — code-reviewer flag from logout UI review)
