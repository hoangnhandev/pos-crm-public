# NoelFoods CRM — Brainstorm Summary (v2, fit codebase)

> Phiên bản mới (2026-06-25) sau khi **bỏ plan cũ** (Express) và re-fit codebase thực tế TanStack Start. Đã qua **Multi-Persona Debate** (5 personas: Architect/Security/Performance/UX/Devil's Advocate) → verdict **CAUTION→GO** sau khi resolve 4 conflicts.

## Problem Statement

App CRM nội bộ cho 1 admin (chủ kho đông lạnh NoelFoods — cá viên, chả cá, tôm, mực). Desktop-first, VND integer, tiếng Việt 100%, cam `#EA580C`. Quản lý: hàng hóa, tồn kho, khách hàng, đơn hàng/POS, hóa đơn (kê khai thuế GTGT), dòng tiền (thu/chi/lãi/lỗ), dashboard. **Có thể mở >1 user (nhân viên kho) trong 6-12 tháng** → role-ready. Deploy Dokku VPS (Contabo).

**Codebase thực tế**: TanStack Start full-stack, UI 10 routes hoàn chỉnh + mock data, **chưa có backend** (mock credentials, KHÔNG DB, KHÔNG auth thật). Ngưng Lovable → hand-code.

## Decisions Locked

| Quyết định  | Chốt                                                                 | Lý do                             |
| ----------- | -------------------------------------------------------------------- | --------------------------------- |
| Framework   | **Giữ TanStack Start** + smoke test kỹ Phase 00                      | fit codebase; pin nitro exact     |
| DB          | **PostgreSQL** (VPS Dokku đã có)                                     | consistency VPS, pg_dump backup   |
| Backend     | **Server functions** `createServerFn` (KHÔNG Express)                | codebase đã scaffold, KISS        |
| Tồn kho     | **Compute-on-read** (movements append-only, SUM delta)               | track hao hụt/rã đông, zero drift |
| Hóa đơn     | **Kê khai thuế GTGT** — immutable + void + credit note + số liên tục | hợp lệ pháp lý                    |
| User scope  | **Role-ready** (1 admin seed, field role, multi-device session)      | có thể >1 user sau này            |
| UI workflow | **Ngưng Lovable, hand-code**                                         | tự kiểm soát src/, không lo regen |

## Architecture

```mermaid
flowchart LR
  R["Client React19 + TanStack Query"] -->|loader/mutation| SF["Server Functions src/server/*.ts"]
  SF --> MW["auth middleware (default-deny)"]
  MW --> PRISMA["Prisma src/server/db.ts"]
  PRISMA --> PG[("PostgreSQL Dokku")]
  SF -.->|setCookie/getCookie| R
```

- **Backend logic** `src/server/*.ts` (auth, products, orders, moneyflow, invoices). `src/lib/` chỉ thuần client utils + shared types (`src/lib/types.ts`).
- **Flow**: TanStack Router `loader` (SSR) → TanStack Query cache → `useMutation` gọi server fn.
- **Auth boundary**: default-deny middleware ở `start.ts` (`requestMiddleware`), wrap MỖI server fn nhạy cảm qua `createMiddleware().server()`. KHÔNG tin `__root.tsx` pathname check (client-only, bypass trivial).
- **Migration mock→DB**: adapter pattern — Phase đầu server fn trả shape giống mock (UI không đổi), sau refactor UI read movements.

## Data Model (Prisma — tiền = Int VND + CHECK)

- `User{id, username unique, passwordHash argon2id, role enum(admin|staff), createdAt}`
- `Session{id, userId FK, token, expiresAt, ip, createdAt}` — revoke được, multi-device
- `Product{id, sku unique, name, categoryId FK, unitId FK, costPrice Int, salePrice Int, imageEmoji, active}`
- `Category{id, name, active}` · `Unit{id, name, active}` (DB-backed, thay union cố định)
- `Customer{id, name, phone, address?, note?, createdAt}` — seed "Khách lẻ" walk-in
- `InventoryMovement{id, productId FK, delta Int, reason enum(initial|sale|return|adjustment), refType?, refId?, createdAt}` **append-only** (chỉ INSERT). Tồn kho = `SUM(delta) GROUP BY productId`. Index `@@index([productId, createdAt])`.
- `Order{id, code unique (DH-xxx), customerId FK, date, status enum(processing|done|cancelled), payment enum(paid|debt), paymentMethod enum(cash|transfer), vatPct Int, note?, createdBy FK, createdAt}` `@@index([createdAt])`
- `OrderItem{id, orderId FK, productId FK, name, qty, unit, price Int, **costPriceSnapshot Int**}` `@@index([orderId])` `@@index([productId])` — snapshot giá vốn (immune đổi giá)
- `Invoice{id, code unique (HD-xxx, số liên tục), orderId FK unique, issuedAt, status enum(valid|void), voidedAt?, parentInvoiceId? (credit note)}` — immutable (void + credit note, KHÔNG edit/delete)
- `Transaction{id, type enum(income|expense), category, amount Int, refType?, refId?, note?, date, createdAt}` `@@index([createdAt])` — dòng tiền
- `AuditLog{id, userId FK, action, entity, entityId, before json?, after json?, ip, createdAt}` — append-only **app-layer** (INSERT qua Prisma only, DB role INSERT-only optional defense-in-depth)
- `LoginAttempt{id, ip, username, count, windowStart}` — rate-limit **Postgres-backed** (persistent qua Dokku restart)

## Auth & Security (role-ready, nghiêm)

- Session cookie HttpOnly + Secure + SameSite=Lax, **argon2id** hash, `crypto.timingSafeEqual` username, **sessions table** (revoke + multi-device)
- **Rate-limit** 5/15ph per IP+username — **Postgres** `LoginAttempt` (KHÔNG in-memory, sống qua restart/scale)
- **CSRF**: origin/Referer header check + SameSite=Lax (bỏ double-submit — dư thừa). Verify raw `$queryRaw` parameterized.
- **Auth middleware default-deny** ở `start.ts`, whitelist chỉ `loginAdmin`. Router `beforeLoad` guard gọi `getSession()` redirect `/login`.
- **CSP strict** (h3 headers) — `connect-src` allow same-origin server fn. CẤM `dangerouslySetInnerHTML` (grep + escape user input: tên KH, địa chỉ, SĐT).
- **Role**: `User.role`, middleware check permission (admin-only routes/fn). Phase đầu chỉ admin, schema role-ready.
- Seed 1 admin `bun run db:seed` (env `ADMIN_PASSWORD` argon2id), KHÔNG register. Reset qua Dokku CLI.
- `SESSION_SECRET` ≥64 bytes (Dokku config, không git). Rotation = DELETE sessions.
- Disable `reportLovableError` prod (leak third party) → local logging. Self-host Be Vietnam Pro (Google Fonts leak IP).

## createOrder (atomic)

```mermaid
sequenceDiagram
  POS->>SF: {customerId, items[], payment, vatPct}
  SF->>DB: $transaction BEGIN
  DB->>DB: SELECT FOR UPDATE product (lock tồn)
  DB->>DB: INSERT Order + OrderItems (snapshot)
  DB->>DB: INSERT InventoryMovement delta=-qty (per item)
  DB->>DB: INSERT Invoice (số liên tục) + AuditLog
  DB-->>SF: commit / rollback toàn phần
```

Transaction NGẮN — validate/parse input trước, chỉ DB write trong tx (không await HTTP/email giữa FOR UPDATE và commit).

## P&L

- Revenue = SUM(order total paid) period · COGS = SUM(qty × costPriceSnapshot) · Gross = Revenue − COGS · Net = Gross − expenses
- VAT: tính trên invoice khi cần (kê khai), flag
- Dashboard: index `(createdAt)` range, `groupBy`/`aggregate` Prisma (KHÔNG fetch-all + reduce JS). staleTime 30s.

## Phases (6: Phase 00 Infra + 01-05)

| Phase                        | Scope                                                                                                                                                                                                    | Routes                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| **00 Infra bootstrap**       | Cut Lovable config, vite tự đứng, **smoke test nitro Node preset** build→run→`/login` 200, Dokku Postgres link, Prisma init + migration 1 (User+Session+LoginAttempt), env, `pg_dump` cron baseline      | —                                                        |
| **01 Core+Auth**             | argon2id, sessions table, rate-limit Postgres, CSRF origin, CSP, auth middleware default-deny, router guard, replace mock creds, seed admin, `/health`, `./docs`                                         | `login.tsx`                                              |
| **02 Products+Tồn**          | Product/Category/Unit, InventoryMovement, compute-on-read (single groupBy + index), hao hụt adjustment, CRUD                                                                                             | `hang-hoa`, `ton-kho`                                    |
| **03 Customers+Đơn+Hóa đơn** | Customer, Order, OrderItem snapshot, atomic createOrder, **invoice immutable + số liên tục + credit note** + jsPDF **font embed vi** A5, POS error/restore (draft localStorage TTL 4h, invalidate query) | `ban-hang` (FREEZE), `don-hang`, `hoa-don`, `khach-hang` |
| **04 Dashboard+Dòng tiền**   | Transaction, P&L (revenue−COGS−expenses), COGS đông lạnh/điện, VAT, recharts loaders                                                                                                                     | `index`, `dong-tien`                                     |
| **05 Ops+Reliability**       | Dokku Node preset deploy, backup pg_dump→gpg→offsite (key offsite riêng), email alerts, monitoring, rollback, AuditLog display, role mgmt                                                                | `cai-dat`                                                |

## Debate Verdict: CAUTION→GO

**Giữ**: Prisma+Postgres, `$tx`+FOR UPDATE, costPriceSnapshot, argon2id, sessions table, compute-on-read, credit note (kê khai), role-ready auth.
**Cắt YAGNI**: double-submit CSRF, in-memory rate-limit, AuditLog DB-role INSERT-only (→ app-layer).
**Caution chính**: nitro 3.0 beta → Phase 00 smoke test + pin exact + Dokku rollback.

## Risks

| Risk                          | Sev  | Mitigation                                              |
| ----------------------------- | ---- | ------------------------------------------------------- |
| nitro beta vỡ prod            | High | pin exact + Phase 00 smoke Node preset + Dokku rollback |
| Server fn không auth          | High | default-deny middleware bắt buộc                        |
| MOCK creds + no cookie        | High | Phase 01 argon2id + session                             |
| Session timeout giữa nhập đơn | Med  | draft localStorage TTL 4h + warning 5ph                 |
| Lỗi mạng POS mất form         | Med  | giữ state + toast VN rõ                                 |
| Lovable sync còn active       | Med  | Phase 00 cut + adapter migration                        |
| PDF dấu tiếng Việt hỏng       | Med  | jsPDF font embed, test Phase 03                         |
| GPG backup key cùng VPS       | Med  | key offsite riêng (USB/password manager)                |

## Success Criteria

- `/login` real auth, session cookie, rate-limit hoạt động
- POS tạo đơn atomic, tồn kho cập nhật real-time, draft recover sau refresh
- Hóa đơn PDF dấu tiếng Việt đúng, số liên tục, void+credit note
- Dashboard P&L đúng (revenue−COGS−expenses), lọc theo kỳ
- Dokku deploy Node preset chạy ổn, `/health` 200, backup daily + email alert
- 58 edge scenarios (từ ck-scenario trước) pass

## Next Steps

1. Tạo implementation plan chi tiết qua `/ck-plan` (6 phases: 00-05)
2. Phase 00 smoke test nitro Node preset **trước** (gate)
3. Implement tuần tự, mỗi phase test + review

## Unresolved (flag cho impl)

- Dokku Postgres share app khác không? (connection pool sizing)
- `@lovable.dev/vite-tanstack-config` cho override nitro preset hay eject? (test Phase 00)
- Dashboard refresh interval real-time hay manual? (TanStack Query staleTime)
