---
title: "NoelFoods CRM — Implementation Plan"
description: "CRM quản lí kho đông lạnh cho 1 admin (chủ kho là dev). TanStack Start full-stack + Prisma + PostgreSQL, Dokku deploy."
status: cancelled
supersededBy: 260625-noelfoods-crm
cancelledReason: "Superseded by v2 plan (260625-noelfoods-crm) sau brainstorm lại fit codebase TanStack Start + Multi-Persona Debate. v1 còn dùng Express riêng + react-router-dom (sai)."
priority: P1
effort: 88h
branch: main
tags: [crm, inventory, pos, invoices, frozen-food, greenfield, tanstack-start]
created: 2026-06-24
---

## Overview

NoelFoods CRM — greenfield CRM kho đông lạnh (cá viên chiên...) cho 1 admin (chủ kho = dev). Tiếng Việt 100%, VND integer, brand cam `#EA580C`, desktop-first. 5 phases tuần tự. KHÔNG staging — local + production. **UI đã generate bằng Lovable (TanStack Router/Start base), backend pivot sang server functions (KHÔNG Express riêng).**

## Tech Stack

- **App**: **TanStack Start** full-stack (1 app) + **TanStack Router** (file-based, `routeTree.gen.ts` auto-gen bởi `@tanstack/router-plugin` — KHÔNG hand-edit) + **TanStack Query** (data fetching/loader). React 19, Vite 8, TS strict.
- **Styling**: Tailwind 4 + shadcn/ui + recharts. Font Be Vietnam Pro.
- **Runtime**: **bun** (bun.lock).
- **Backend logic**: `createServerFn` trong `src/server/*.ts` (KHÔNG Express riêng). Prisma + PostgreSQL. Zod validate.
- **Deploy**: Nitro (Node preset) build `.output/server/index.mjs` → Dokku (`Procfile: web: node .output/server/index.mjs`). Postgres service link. Let's Encrypt HTTPS.
- **Auth**: session cookie (HttpOnly/Secure/SameSite=Lax) qua h3/nitro + argon2 + rate-limit 5/15ph + CSRF double-submit (header `X-CSRF-Token`) + **origin header check** + session rotation + TTL 8h sliding.

## Global Constraints (verbatim từ spec)

- **Money**: integer VND (đồng), KHÔNG float. DB CHECK `total_cents >= 0`, `qty >= 0`.
- **Cost flow**: cost_price cố định + **snapshot cost_price vào order_item** (`productId` + `costPriceSnapshot`) lúc bán.
- **Inventory**: `inventory_movements` append-only + **COMPUTE-ON-READ** `SUM(delta) GROUP BY product`. KHÔNG cột stock cache, KHÔNG reconcile cron. Index `(product_id, created_at)`. UI `Product.stock` field = fill từ API computed value.
- **Invoice**: immutable sau phát hành (chỉ void + credit note + audit).
- **Audit**: append-only, DB role INSERT-only (revoke UPDATE/DELETE audit_logs). KHÔNG hash chain.
- **Atomic**: order+items+movements+audit trong 1 Prisma `$transaction` + `SELECT FOR UPDATE` trên products row (chạy TRONG server function `createOrder`). Chống race, tồn kho không âm.
- **Security**: helmet CSP strict (`default-src 'self'; script-src 'self'; object-src 'none'`), CẤM `dangerouslySetInnerHTML`, origin check server functions, Prisma parameterized (no raw SQL ngoài `$queryRaw` lock).
- **PII**: SKIP at-rest column encryption. Encrypt backup offsite + access log. SKIP retention mechanism (Nghị định 13 — user chọn skip).
- **1 admin seeded**, KHÔNG register. Quên MK = reset runbook qua Dokku CLI (residual lockout accepted).
- **Walk-in**: có "Khách lẻ" mặc định POS.
- **KHÔNG staging**: local + production only. Migration: test local trước prod, maintenance window (KHÔNG zero-downtime).
- **Folder structure (KHÔNG Express riêng)**: flat `src/{components,routes,lib,hooks,server}` + `prisma/` ở root. **Service layer = `src/server/` (server functions, viết TAY, FREEZE khỏi Lovable regen)**. **POS freeze = `src/routes/ban-hang.tsx`**. `routeTree.gen.ts` auto-gen (KHÔNG hand-edit).

## Phases

| #   | Phase                                                                   | Status  | Progress | Effort | Blocks |
| --- | ----------------------------------------------------------------------- | ------- | -------- | ------ | ------ |
| 01  | [Setup, Auth & Security](./phase-01-setup-auth-security.md)             | pending | 0%       | 20h    | 02-05  |
| 02  | [Products & Inventory](./phase-02-products-inventory.md)                | pending | 0%       | 15h    | 03-04  |
| 03  | [Customers, Orders & Invoices](./phase-03-customers-orders-invoices.md) | pending | 0%       | 26h    | 04     |
| 04  | [Dashboard & Money Flow](./phase-04-dashboard-money-flow.md)            | pending | 0%       | 15h    | —      |
| 05  | [Ops & Reliability](./phase-05-ops-reliability.md)                      | pending | 0%       | 12h    | —      |

## Key Dependencies

- 01 → 02 → 03 → 04 (module tuần tự). 05 độc lập (ops, chạy song song sau 01 DB prod up).
- TanStack Start base (server.ts/start.ts/router.tsx/\_\_root.tsx/app-shell.tsx) đã có từ Lovable — Phase 01 extend KHÔNG rewrite.

## Critical Risks (tóm tắt — chi tiết phase files)

| Risk                                         | Sev      | Mitigation                                                                                  | Phase |
| -------------------------------------------- | -------- | ------------------------------------------------------------------------------------------- | ----- |
| Race xuất kho concurrent                     | Critical | `SELECT FOR UPDATE` + `$transaction` trong server fn                                        | 02/03 |
| Crash giữa order/audit/invoice               | Critical | `$transaction` atomic rollback                                                              | 03    |
| Invoice bị sửa/xóa                           | Critical | Immutable + DB role + audit append-only                                                     | 03    |
| XSS qua note                                 | Critical | CSP strict + escape + cấm dangerouslySetInnerHTML                                           | 01    |
| CSRF                                         | High     | SameSite=Lax + token double-submit + origin check                                           | 01    |
| Inventory cache drift                        | ~~High~~ | ELIMINATED — compute-on-read                                                                | 02    |
| **Lovable regen phá server functions / POS** | **High** | **FREEZE `src/server/` + `src/routes/ban-hang.tsx` + git gate (review diff 2 khu vực này)** | 01/03 |
| Quên MK / mất VPS                            | High     | Reset runbook, residual accepted                                                            | 05    |

## Success Metrics

- Tạo đơn < 30s (5 thao tác). Dashboard load < 2s. Lãi/lỗ chênh ≤ 0₫ vs tính tay. Backup restore test pass hàng tháng. 0 hóa đơn edit/xóa sau phát hành. Tồn kho không âm dưới concurrent load.

## Unresolved Questions

1. Hóa đơn: nội bộ only hay e-invoice thuế? (MVP: nội bộ.)
2. Xuất Excel báo cáo hay chỉ app + PDF? (MVP: PDF.)
3. Nhiều chi nhánh/kho sau này? (MVP: 1 kho.)
4. Thanh toán: tiền mặt/ck hay QR/quẹt thẻ? (MVP: tiền mặt/ck.)
5. KH thanh toán thiếu/thừa (nợ) — track công nợ trong P03 hay defer? (Recommend: defer, P04+.)
