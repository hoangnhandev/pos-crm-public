---
phase: "00"
title: "Domain Migration — Order Service Refactor"
status: completed
priority: P1
effort: "5h"
dependencies: []
---

# Phase 00 — Domain Migration & Order Service Refactor

## Context

- [prisma/schema.prisma](../../prisma/schema.prisma) — current schema
- [src/lib/pos.functions.ts](../../src/lib/pos.functions.ts) — POS createOrder (atomic tx)
- [src/lib/orders.functions.ts](../../src/lib/orders.functions.ts) — cancelOrder
- [src/server/order-service.server.ts](../../src/server/order-service.server.ts) — generateOrderCode, toOrderDTO
- [src/server/invoice-service.server.ts](../../src/server/invoice-service.server.ts) — InvoiceSequence pattern (reference for OrderSequence)

## Overview

Add `NEW` status, `OrderSource` enum, nullable `createdBy`, `webRequestId`, delivery snapshot fields, and `OrderSequence` model. Extract shared finalize logic from POS. Replace count-based order code with DB-backed sequence.

## Key Insights

- Current `generateOrderCode` uses `count+1` with retry and timestamp fallback — racy under concurrent transactions. Replace with `OrderSequence` singleton (mirrors existing `InvoiceSequence` pattern).
- `Order.createdBy` becomes nullable. FK keeps `onDelete: Restrict` (not SetNull) — deleting a User who owns orders is blocked, preventing orphan data.
- DB CHECK constraints enforce source↔field invariants atomically.
- `Customer.phone` is non-unique in current schema (indexed but not `@unique`) — safe for multi-match resolution logic.
- Delivery snapshot fields (`recipientName`, `recipientPhone`, `deliveryAddress`) on Order decouple from Customer record changes.

## Schema Changes

```prisma
enum OrderSource { POS  WEB }

// OrderStatus: add NEW before PROCESSING
enum OrderStatus {
  NEW         // web order awaiting confirmation
  PROCESSING  // đang xử lý (POS immediate, WEB after confirm)
  DONE
  CANCELLED
}

model OrderSequence {
  id         Int      @id @default(autoincrement())
  prefix     String   @unique @default("DH")   // always "DH"
  nextNumber Int      @default(1)
  updatedAt  DateTime @updatedAt
}

model Order {
  // ... existing fields ...
  source         OrderSource   @default(POS)
  createdBy      Int?          // nullable for WEB; FK onDelete: Restrict
  user           User?         @relation(fields: [createdBy], references: [id], onDelete: Restrict)
  webRequestId   String?       @unique  // UUID idempotency key for WEB orders
  recipientName  String?       // delivery contact snapshot
  recipientPhone String?       // delivery phone snapshot
  deliveryAddress String?      // delivery address snapshot
}
```

### DB CHECK Constraints (raw SQL in migration)

```sql
-- Source ↔ createdBy invariant
ALTER TABLE "Order" ADD CONSTRAINT "order_source_createdby_ck"
  CHECK (
    (source = 'WEB' AND "createdBy" IS NULL)
    OR (source = 'POS' AND "createdBy" IS NOT NULL)
  );

-- Source ↔ webRequestId invariant
ALTER TABLE "Order" ADD CONSTRAINT "order_source_requestid_ck"
  CHECK (
    (source = 'WEB' AND "webRequestId" IS NOT NULL)
    OR (source = 'POS' AND "webRequestId" IS NULL)
  );

-- WEB orders must have recipient contact
ALTER TABLE "Order" ADD CONSTRAINT "order_web_contact_ck"
  CHECK (
    source != 'WEB'
    OR ("recipientName" IS NOT NULL AND "recipientPhone" IS NOT NULL)
  );
```

## Architecture / Data Flow

```
OrderSequence (singleton row, prefix="DH"):
  generateOrderCode(tx):
    SELECT "nextNumber" FROM "OrderSequence" WHERE prefix='DH' FOR UPDATE
    → code = "DH-{nextNumber}"
    → UPDATE SET nextNumber = nextNumber + 1
    → return code

  Init migration: compute max existing DH-NNNN → set nextNumber = max+1

Service extraction:
  pos.functions.ts (steps 4-8) → order-finalize.server.ts::finalizeOrder(tx, {...})
  pos.functions.ts calls finalizeOrder internally (no behavior change)
  Phase 05 confirmWebOrder calls finalizeOrder with admin user
```

## Files

| Action | Path | Purpose |
|--------|------|---------|
| Modify | `prisma/schema.prisma` | Add `OrderSource`, `OrderSequence`, `Order.source/webRequestId/recipient*/deliveryAddress`, make `createdBy` optional with `onDelete: Restrict`, add `NEW` to `OrderStatus` |
| Create | `prisma/migrations/YYYYMMDD_web_order_source/migration.sql` | Migration: enums, nullable, sequence model, CHECK constraints, init sequence from existing data |
| Create | `src/server/order-sequence.server.ts` | `generateOrderCode(tx)` using OrderSequence FOR UPDATE |
| Create | `src/server/order-finalize.server.ts` | Extracted shared finalize logic (stock validate, movements, invoice, audit) |
| Modify | `src/lib/pos.functions.ts` | Import `generateOrderCode` from new module; call `finalizeOrder` |
| Modify | `src/lib/orders.functions.ts` | Handle cancel for NEW status (no movement reversal needed) |
| Modify | `src/lib/types.ts` | Add `OrderSource`, update `OrderDTO` (source, webRequestId, recipient fields), add `NEW` status |
| Modify | `src/server/order-service.server.ts` | Remove old `generateOrderCode`; update `toOrderDTO` to include new fields |

## Detailed Steps

1. **Schema migration**
   - Add `enum OrderSource { POS WEB }`
   - Insert `NEW` into `OrderStatus` enum (before PROCESSING)
   - Add `source OrderSource @default(POS)` to Order
   - Change `createdBy Int` → `createdBy Int?`, relation `onDelete: Restrict`
   - Add `webRequestId String? @unique`
   - Add `recipientName String?`, `recipientPhone String?`, `deliveryAddress String?`
   - Add `OrderSequence` model: `{ id, prefix String @unique @default("DH"), nextNumber Int @default(1), updatedAt DateTime @updatedAt }`
   - Raw SQL in migration:
     - Initialize `OrderSequence` defensively from sequential-format codes only: `INSERT INTO "OrderSequence" (prefix, "nextNumber", "updatedAt") SELECT 'DH', COALESCE(MAX(CAST(SUBSTRING(code FROM 4) AS INT)), 0) + 1, NOW() FROM "Order" WHERE code ~ '^DH-[0-9]{1,9}$';`
     - Before migration, report any non-sequential legacy codes (for example timestamp fallback) separately; they remain unique history rows but must not inflate/overflow the Int sequence.
     - Add three CHECK constraints (source↔createdBy, source↔webRequestId, web↔contact)

2. **`generateOrderCode` — new service** (`src/server/order-sequence.server.ts`)
   - `export async function generateOrderCode(tx: Prisma.TransactionClient): Promise<string>`
   - `SELECT "nextNumber" FROM "OrderSequence" WHERE prefix = 'DH' FOR UPDATE`
   - If no row → error (migration must have initialized)
   - Code = `DH-${nextNumber}`
   - `UPDATE "OrderSequence" SET "nextNumber" = nextNumber + 1 WHERE prefix = 'DH'`
   - Return code
   - No fallback — if sequence missing, throw (fail-fast)

3. **Extract `finalizeOrder` service** (`src/server/order-finalize.server.ts`)
   - **Precondition**: caller has already locked products FOR UPDATE (via sorted ascending ID query)
   - Input: `tx`, `{ orderId, items: OrderItemRow[], userId, discount, vatPct }`
   - Steps: validate stock per item → insert movements → generate invoice → update status PROCESSING → audit
   - Returns: `{ invoiceCode, total }`
   - Documents precondition clearly in JSDoc
   - For WEB orders: calculates from immutable OrderItem snapshots already stored
   - Issues invoice exactly once (idempotent check: if invoice exists for orderId, throw)

4. **Refactor POS createOrder**
   - Import `generateOrderCode` from `src/server/order-sequence.server.ts`
   - Lock products in **sorted ascending** order: `ids.sort((a,b) => a-b)` before FOR UPDATE
   - After order insert → call `finalizeOrder(tx, { orderId: order.id, items, userId: user.id, discount, vatPct })`
   - Return shape unchanged: `{ ok, orderId, orderCode, invoiceCode, total }`
   - POS observable behavior UNCHANGED

5. **Update cancelOrder** for NEW/WEB orders
   - If `order.status === 'NEW'` → skip movement reversal + invoice void (none exist), just set CANCELLED + audit
   - Existing PROCESSING cancel path unchanged

6. **Update types**
   - `OrderDTO.source: 'POS' | 'WEB'`
   - `OrderDTO.status` union add `'NEW'`
   - `OrderDTO.recipientName`, `OrderDTO.recipientPhone`, `OrderDTO.deliveryAddress`
   - `OrderDTO.webRequestId` (nullable)

7. **Update toOrderDTO** to include source, recipient fields, webRequestId

8. **Remove old `generateOrderCode`** from `order-service.server.ts`

## Todo List

- [x] Write + apply Prisma migration (enum + nullable + OrderSequence + CHECK constraints + init sequence)
- [x] Create `order-sequence.server.ts` with `generateOrderCode(tx)` using FOR UPDATE
- [x] Create `order-finalize.server.ts` (precondition: products already locked)
- [x] Refactor `pos.functions.ts`: sorted lock order, use new generateOrderCode, call finalizeOrder
- [x] Update `cancelOrder` for NEW status
- [x] Update types (DTO + schema)
- [x] Update `toOrderDTO` (source, recipient, webRequestId)
- [x] Remove old generateOrderCode from order-service.server.ts
- [x] `bunx tsc --noEmit` passes
- [x] `bun run build` succeeds
- [x] Manual POS smoke test: create order → verify movements + invoice created

## Tests / Validation

| Test | Method |
|------|--------|
| POS create order → same output as before | Manual: create order via `/ban-hang`, verify order+invoice+movements |
| Cancel PROCESSING order → reverses movements | Existing behavior, re-verify |
| Cancel NEW order → no movement reversal | New: create NEW order (via psql), cancel via UI, verify no movements created |
| **OrderSequence concurrent**: two tx call generateOrderCode simultaneously | FOR UPDATE serializes; both get unique sequential codes |
| **OrderSequence init**: existing DH-47 orders → nextNumber = 48 | Verify after migration |
| CHECK: `INSERT source='POS', createdBy=NULL` | → error |
| CHECK: `INSERT source='WEB', webRequestId=NULL` | → error |
| CHECK: `INSERT source='WEB', recipientName=NULL` | → error |
| CHECK: `INSERT source='POS', webRequestId='abc'` | → error |
| `onDelete: Restrict` on User with orders → delete blocked | Verify FK constraint |
| POS lock order: products locked in ascending ID order | Code review + integration test |
| TypeCheck | `bunx tsc --noEmit` exit 0 |
| Build | `bun run build` exit 0 |

## Success Criteria

- [x] POS `createOrder` returns identical results (orderCode, invoiceCode, total)
- [x] Schema has `OrderSource`, `NEW` status, nullable `createdBy` with `onDelete: Restrict` + CHECKs
- [x] `OrderSequence` model exists; `generateOrderCode` uses FOR UPDATE (no count/timestamp)
- [x] `webRequestId` unique field present; CHECK enforces WEB↔non-null
- [x] Delivery snapshot fields present; CHECK enforces WEB→name+phone required
- [x] `finalizeOrder` service exists, documents precondition, called by POS
- [x] `cancelOrder` handles NEW status gracefully
- [x] Products locked in deterministic ascending ID order in POS
- [x] No regression in existing order/invoice flows (verified via manual smoke test against real DB)

## Risks

| Risk | Impact | Mitigation |
|------|--------|-----------|
| Migration breaks prod if applied during traffic | Low (0 active orders in DB) | Apply during maintenance window |
| `finalizeOrder` extraction introduces subtle bug | Med | Compare POS output before/after; identical audit log shape |
| CHECK constraint blocks existing NULL createdBy rows | None (all existing orders have createdBy set) | Safe |
| OrderSequence init miscalculates from non-numeric DH codes | Low | Migration uses CAST with WHERE code LIKE 'DH-%'; verified empty/clean |
| `onDelete: Restrict` blocks admin user deletion | Intentional | Admin cannot delete self if they have orders — correct behavior |

## Security

- No new public surface in this phase
- CHECK constraints prevent application bugs from creating inconsistent data
- `onDelete: Restrict` prevents orphan orders (stronger than SetNull)
- Nullable createdBy cannot accidentally bypass auth (enforced by source invariant + CHECK)

## Next Steps

→ Phase 01: public API endpoints consume OrderSequence + webRequestId for WEB orders
→ Phase 05: CRM UI calls `finalizeOrder` for confirmation
