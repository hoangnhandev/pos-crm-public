---
phase: "05"
title: "CRM Web-Order Workflow"
status: completed
priority: P1
effort: "4h"
dependencies: ["phase-00", "phase-01"]
---

# Phase 05 — CRM Web-Order Workflow

## Context

- [src/routes/don-hang.tsx](../../src/routes/don-hang.tsx) — current order list UI
- [src/lib/orders.functions.ts](../../src/lib/orders.functions.ts) — getOrders, cancelOrder
- [src/server/order-finalize.server.ts] — extracted in Phase 00 (precondition: products already locked)
- Phase 00 provides: deterministic ascending lock order for products

## Overview

Add CRM UI for staff to view, confirm, and reject web orders. Confirmation acquires product locks in **deterministic ascending ID order** (same as POS), then locks/re-reads Order, revalidates, and calls `finalizeOrder`. This prevents deadlocks between POS and confirm running concurrently.

## Key Insights

- **Confirmation lock order (CRITICAL)**: 
  1. Preliminary read: load Order + items to get product IDs
  2. Sort product IDs ascending (same deterministic order as POS)
  3. Lock products FOR UPDATE in sorted order
  4. Lock/re-read Order FOR UPDATE — revalidate `status=NEW AND source=WEB` (may have changed between preliminary read and lock)
  5. Call `finalizeOrder` (which documents precondition: products already locked)
  6. This matches POS: lock products sorted ascending → then operate
  - Reject: only lock Order FOR UPDATE (no products involved)
- `finalizeOrder` precondition: products already locked. It calculates from **immutable OrderItem snapshots** for WEB orders. Issues invoice once (idempotent check: reject if invoice exists for orderId). Appends movements. Audit.
- **Telegram** (if desired for confirm): post-commit, bounded, log failure. Not implemented here unless requested (Phase 01 already fires on order creation).
- Order detail dialog shows **delivery snapshots** (recipientName, recipientPhone, deliveryAddress) from Order, not from Customer record.

## Architecture / Data Flow

```
Staff opens /don-hang:
  getOrders() returns all orders (includes source, status)
  UI shows "Đơn web" filter → NEW+WEB orders

Staff clicks "Xác nhận":
  confirmWebOrder({ orderId }) → server fn handler:
    1. getCurrentUser() (auth, default-deny)
    2. Preliminary read (outside tx or start of tx):
       Load order items → get productIds → sort ascending
    3. $transaction:
       a. Lock products FOR UPDATE in sorted ascending ID order
       b. Lock Order FOR UPDATE: SELECT ... WHERE id=$1 FOR UPDATE
       c. Re-read Order: verify status=NEW AND source=WEB (revalidate after lock)
       d. If not valid → throw (another admin confirmed/rejected between read and lock)
       e. finalizeOrder(tx, { orderId, items: order.items, userId, discount, vatPct })
          → validate stock (from already-locked products)
          → insert movements
          → generate invoice (once — reject if exists)
          → update status → PROCESSING
          → audit
    4. Return { ok, invoiceCode }

Staff clicks "Từ chối":
  rejectWebOrder({ orderId, reason }) → server fn handler:
    1. getCurrentUser()
    2. $transaction:
       a. Lock Order FOR UPDATE
       b. Verify status=NEW AND source=WEB
       c. Update status → CANCELLED
       d. AuditLog { action: 'reject_web_order', reason }
    3. Return { ok }
```

## Files

| Action | Path | Purpose |
|--------|------|---------|
| Create | `src/lib/web-order.functions.ts` | `confirmWebOrder`, `rejectWebOrder` server fns |
| Modify | `src/routes/don-hang.tsx` | NEW filter, source badge, confirm/reject buttons, delivery snapshot display |
| Modify | `src/lib/types.ts` | Add `confirmWebOrderSchema`, `rejectWebOrderSchema` |

## Detailed Steps

1. **Input schemas** (in `src/lib/types.ts`)
   ```ts
   confirmWebOrderSchema = z.object({ orderId: z.number().int().positive() })
   rejectWebOrderSchema = z.object({ orderId: z.number().int().positive(), reason: z.string().trim().max(500).optional() })
   ```

2. **`confirmWebOrder` server fn** (`src/lib/web-order.functions.ts`)
   ```
   Handler:
     user = getCurrentUser()
     // Preliminary read for product IDs
     orderPreview = prisma.order.findUnique({ where: { id: orderId }, include: { items: true } })
     if (!orderPreview) throw "Đơn không tồn tại"
     productIds = orderPreview.items.map(i => i.productId).sort((a,b) => a - b)  // ASCENDING

     prisma.$transaction(async (tx) => {
       // 1. Lock products in deterministic ascending order (SAME AS POS)
       await tx.$queryRaw`SELECT id FROM "Product" WHERE id IN (${Prisma.join(productIds)}) ORDER BY id FOR UPDATE`

       // 2. Lock and re-read Order
       const [order] = await tx.$queryRaw`SELECT * FROM "Order" WHERE id = ${orderId} FOR UPDATE`
       // 3. Revalidate (may have changed between preliminary read and lock)
       if (order.status !== 'NEW' || order.source !== 'WEB')
         throw "Đơn không ở trạng thái chờ xác nhận"

       // 4. Load items (immutable snapshots — already stored at creation)
       const items = await tx.orderItem.findMany({ where: { orderId } })

       // 5. finalizeOrder — precondition: products already locked above
       // Calculates from OrderItem snapshots (immutable), NOT from Product table prices
       // Issues invoice once, appends movements, audits
       return finalizeOrder(tx, { orderId, items, userId: user.id, discount: order.discount, vatPct: order.vatPct })
     })
   ```

3. **`finalizeOrder` behavior for WEB orders** (clarification from Phase 00):
   - **Precondition documented**: products MUST be locked before calling
   - Validates stock per item: `computeStockAtTx(tx, item.productId)` ≥ `item.qty`
   - Inserts movements: `delta: -item.qty, reason: 'sale', refType: 'Order', refId: orderId`
   - Generates invoice: `generateInvoiceNumber(tx)` → create invoice. **Idempotent check**: if invoice already exists for orderId → throw (prevents double-invoice)
   - Updates order status: `PROCESSING`
   - Audit log: `confirm_web_order` with invoiceCode
   - For WEB: uses `item.price` and `item.costPriceSnapshot` from OrderItem (immutable snapshots set at creation)
   - **POS observable behavior unchanged** — POS still calculates from fresh product data at creation time

4. **`rejectWebOrder` server fn**
   - Lock Order FOR UPDATE → verify NEW+WEB → CANCELLED + audit
   - No product locks needed (no stock operation)

5. **UI updates** (`src/routes/don-hang.tsx`)
   - Status filter: add "Chờ xác nhận" (NEW) tab
   - Source badge: 🌐 for WEB orders
   - NEW+WEB actions: ✅ Confirm + ❌ Reject buttons
   - Confirm dialog: "Xác nhận đơn #{code}? Sẽ trừ tồn kho và xuất hóa đơn."
   - Reject dialog: reason textarea + confirm
   - **Delivery info display**: show `recipientName`, `recipientPhone`, `deliveryAddress` from Order (snapshots), NOT from Customer record
   - Toast: success/error with actionable messages
   - Invalidate: orders + stock + invoices queries

6. **Status badge update**: NEW → orange/warning "Chờ xác nhận"

## Todo List

- [x] Add input schemas to types.ts
- [x] Create `web-order.functions.ts` with confirmWebOrder (sorted lock + revalidate) + rejectWebOrder
- [x] Update don-hang.tsx: NEW filter, source badge, confirm/reject UI, delivery snapshot display
- [x] Add status badge for NEW
- [x] Add confirm/reject dialogs with mutations
- [x] `bunx tsc --noEmit` passes
- [x] `bun run build` succeeds
- [x] E2E: create web order (via API) → confirm in UI → verify stock + invoice (verified via direct transaction-logic script, not browser UI, due to unrelated sandbox SSR issue — see phase notes)

## Tests / Validation

| Test Case | Expected |
|-----------|----------|
| Confirm NEW+WEB order with sufficient stock | Status → PROCESSING, movements created, invoice issued |
| Confirm same order twice (idempotency) | Second throws "Đơn không ở trạng thái chờ xác nhận" |
| Confirm order with insufficient stock | Throws "Tồn kho không đủ: {name} chỉ còn {n}" |
| Confirm POS order (source ≠ WEB) | Throws — only WEB orders confirmable |
| Confirm PROCESSING order | Throws — only NEW status |
| Reject NEW+WEB order | CANCELLED, no movements, no invoice, audit |
| Reject already-cancelled order | Throws |
| **Two admins confirm same order simultaneously** | One succeeds, other gets "not NEW" (FOR UPDATE serializes) |
| **POS creates order WHILE confirm runs on different products** | No deadlock (same ascending lock order) |
| **Confirm multi-product order: products locked ascending** | Verify via test: product IDs [5,2,8] locked as [2,5,8] |
| **Concurrent POS (products [2,5]) + confirm (products [2,5,8])** | No deadlock; both lock 2→5 first |
| **finalizeOrder rejects if invoice already exists** | Double-call → error, not double-invoice |
| **UI shows delivery snapshots from Order** | recipientName/Phone/Address displayed, not Customer fields |
| **Mutated price in Product table** | Confirm uses OrderItem.price snapshot, not current Product.salePrice |
| **Inactive product at confirm time** | Stock check still valid (movements independent of active flag) |
| UI shows NEW orders in "Chờ xác nhận" tab | Filter works |

## Success Criteria

- [x] Staff can confirm web orders → stock deducted + invoice issued atomically
- [x] Staff can reject → clean cancellation, no side effects
- [x] Confirmation uses deterministic ascending product lock order (matches POS)
- [x] Confirmation re-reads Order after acquiring locks (handles race between read and lock)
- [x] finalizeOrder uses immutable OrderItem snapshots for calculation (WEB)
- [x] Invoice issued exactly once per order (idempotent check)
- [x] UI shows delivery snapshots from Order, not Customer
- [x] No deadlock between POS and confirm operations
- [x] Error messages are actionable ("tồn không đủ" names the product)
- [x] POS flow unchanged

## Risks

| Risk | Impact | Mitigation |
|------|--------|-----------|
| Admin confirms product with stock=0 | Expected | Clear error; admin imports stock first |
| Long tx on large order | Low (max 20 items) | Acceptable |
| Preliminary read stale (order confirmed between read and tx) | None | Re-read inside tx after lock; revalidate |
| Product deactivated between order creation and confirm | Low | Stock check is independent of active flag; movements still valid |

## Security

- `getCurrentUser()` required — no public access
- FOR UPDATE prevents race conditions
- Deterministic lock order prevents deadlocks
- Audit trail records who confirmed/rejected
- Web orders cannot bypass confirmation to directly create invoices/movements
- Delivery data displayed from immutable Order snapshots

## Next Steps

→ Phase 06: E2E validation of complete flow (landing → CRM confirm → stock/invoice)
