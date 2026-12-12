# Phase 02 — Products & Inventory

## Context Links

- Plan: [plan.md](./plan.md)
- Phase 01: [phase-01-setup-auth-security.md](./phase-01-setup-auth-security.md)
- Scenarios: `scenario-report.md` (#4,5,6,7,11,14,16,17,21,39,41,52,53,58)
- Predict: `predict-report.md` (Recs 1,4,11,12)

## Overview

- **Priority**: P1
- **Status**: pending (blocked by Phase 01)
- **Description**: CRUD products, nhập/xuất `inventory_movements` append-only, **compute-on-read** stock (`SUM(delta)`), cảnh báo tồn thấp (`min_stock`), `SELECT FOR UPDATE` row lock chống race, audit log. Services folder structure.

## Key Insights

- **COMPUTE-ON-READ** (predict Rec 1): KHÔNG cột `stock_quantity` cache, KHÔNG reconcile cron. Stock = `SELECT SUM(delta) FROM inventory_movements WHERE product_id=?`. **Zero drift** (single source of truth). Index `(product_id, created_at)`.
- **Append-only movements** (predict Rec 4): adjustment = delta +/- mới, KHÔNG hard-edit/sửa dòng cũ.
- **Row lock** (predict Rec 11): `SELECT FOR UPDATE` trên products row trong transaction xuất kho → tồn kho không âm dưới concurrent.
- **cost_price bắt buộc** trước khi bán (scenario #52): warning "chưa có vốn", KHÔNG block tạo SP nhưng block POS bán nếu cost_price=0/NULL (phase 03).
- **Block soft-delete** SP có order_items reference (phase 03): ở phase 02 block hard-delete SP có movement.
- **Unit lock** (scenario #58): KHÔNG đổi đơn vị sau khi có movement (block UI + BE validate).

## Requirements

### Functional

- F1: CRUD products: `{name, sku (unique), unit, cost_price (Vnd int), sell_price (Vnd int), min_stock, note}`.
- F2: List products + search (name/sku) + paginate. Filter tồn thấp (`stock <= min_stock`).
- F3: Nhập kho: chọn SP + số lượng + lý do (init/nhập/thêm) → tạo movement `delta>0`.
- F4: Xuất kho: chọn SP + số lượng + lý do (hỏng/mất/điều chỉnh) → movement `delta<0`. Validate `qty <= stock`.
- F5: Stock read: `GET /api/products/:id/stock` → `SUM(delta)`. Bulk `GET /api/products?include=stock`.
- F6: Lịch sử movement `GET /api/products/:id/movements` (paginate, sort desc).
- F7: Audit log mỗi create/update/delete product + mỗi movement (who/when/before/after).

### Non-functional

- NF1: Zod validate mọi route. Integer VND. CHECK constraints DB.
- NF2: Row lock `SELECT FOR UPDATE` cho xuất kho concurrent.
- NF3: `inventory_movements` append-only (BE không expose PUT/DELETE route, DB role INSERT-only).
- NF4: Index `(product_id, created_at)` trên movements. Index `(sku)` unique.
- NF5: Try-catch, file <200 dòng, modular (route/service/schema tách).

## Architecture

### Compute-on-Read Stock Query

```sql
SELECT p.*, COALESCE(SUM(m.delta), 0)::bigint AS stock
FROM products p
LEFT JOIN inventory_movements m ON m.product_id = p.id
WHERE p.deleted_at IS NULL
GROUP BY p.id;
```

### Atomic Xuất Kho (row lock)

```ts
await prisma.$transaction(async (tx) => {
  const product = await tx.$queryRaw`
    SELECT id, name FROM products WHERE id=${productId}
    FOR UPDATE
  `; // row lock
  const stock = await computeStock(tx, productId);
  if (stock < qty) throw new Error("Tồn kho không đủ");
  await tx.inventoryMovement.create({
    data: { productId, delta: -qty, reason, refType: "manual_out", userId },
  });
  await tx.auditLog.create({
    data: {
      userId,
      action: "inventory_out",
      entity: "product",
      entityId: productId,
      before: { stock },
      after: { stock: stock - qty },
    },
  });
});
```

### Data Flow — Xuất kho

```
FE form (SP select + qty + reason) → POST /api/inventory/movements
  → auth-guard → CSRF → zod validate
  → $transaction: SELECT FOR UPDATE product → compute stock → if stock<qty 422
    → INSERT movement (delta<0) → INSERT audit
  → 201 {movement, newStock}
```

## Related Code Files

- **Create (BE)**: `src/routes/products.ts`, `src/routes/inventory.ts`, `src/services/product-service.ts`, `src/services/inventory-service.ts`, `src/schemas/product.ts`, `src/schemas/inventory.ts`, Prisma models `Product`, `InventoryMovement`, `AuditLog` (extend).
- **Create (FE)**: `src/pages/products/` (list, form), `src/services/products.ts`, `src/services/inventory.ts`, `src/lib/stock.ts` (format tồn thấp badge).
- **Modify**: `prisma/schema.prisma`, `server.ts` (mount routes).

## Implementation Steps

1. **Prisma models**: `Product {id, name, sku unique, unit, costPrice BigInt, sellPrice BigInt, minStock Int default 0, note, createdAt, updatedAt, deletedAt}`. `InventoryMovement {id, productId, delta BigInt, reason String, refType String, refId String?, createdAt, userId}`. Migration.
2. **DB constraints**: raw SQL migration — `ALTER TABLE products ADD CONSTRAINT cost_price_c CHECK (cost_price >= 0)`, similar sell_price, `min_stock >= 0`; `ALTER TABLE inventory_movements ADD CHECK (delta != 0)`. Index `CREATE INDEX idx_movements_product_time ON inventory_movements(product_id, created_at)`.
3. **DB role**: GRANT trên products/movements/audit. inventory_movements: INSERT + SELECT only (no UPDATE/DELETE).
4. **Services** `product-service.ts`: create/update/softDelete/list/search/paginate. Stock compute helper `computeStock(tx, productId)`.
5. **Services** `inventory-service.ts`: `addMovement(productId, delta, reason, refType, refId, userId)` — validate qty>0, compute stock, FOR UPDATE lock, CHECK stock>=abs(delta) nếu delta<0, audit.
6. **Routes** `/api/products`: GET (list+search+paginate+stock), POST, GET/:id, PUT/:id, DELETE (soft-delete if no movements else 409). All auth+CSRF.
7. **Routes** `/api/products/:id/movements`: GET history paginate.
8. **Routes** `/api/inventory/movements`: POST (in/out) zod `{productId, qty>0, type:'in'|'out', reason, note?}`.
9. **Audit**: wrap create/update/delete + movement trong service (reuse pattern phase 01 audit helper).
10. **FE services**: `services/products.ts` (CRUD+search), `services/inventory.ts` (movement).
11. **FE pages** `/products`: list table (sortable, paginate, badge tồn thấp đỏ if stock<=min_stock), search, "Thêm SP" form, edit form. Empty state "Chưa có sản phẩm" + CTA (scenario #15).
12. **FE pages** `/products/:id`: detail + stock read + movement history timeline. Buttons "Nhập kho"/"Xuất kho".
13. **FE MoneyInput** cho cost_price/sell_price (reuse phase 01).
14. **Block unit change** UI khi SP có movement (disable select + tooltip).
15. **Validate cost_price=0** warning (KHÔNG block create, warn UI "chưa có vốn").

## Todo List

- [ ] Prisma Product + InventoryMovement models
- [ ] Migration + CHECK constraints + index (product_id, created_at)
- [ ] DB role grants (movements INSERT+SELECT only)
- [ ] product-service (CRUD + computeStock helper)
- [ ] inventory-service (addMovement + FOR UPDATE + audit)
- [ ] routes /api/products (list/search/paginate/stock)
- [ ] routes /api/products/:id/movements
- [ ] routes /api/inventory/movements (in/out)
- [ ] Audit log integration
- [ ] FE services products + inventory
- [ ] FE products list + search + badge tồn thấp + empty state
- [ ] FE product detail + movement history + nhập/xuất buttons
- [ ] FE forms zod-react-hook-form + MoneyInput
- [ ] Block unit change khi có movement
- [ ] cost_price=0 warning

## Success Criteria (Acceptance Gates)

- [ ] **#11** 2 request xuất kho concurrent cùng SP, qty=stock → 1 OK + 1 fail (422), stock không âm (row lock)
- [ ] **#6** Xuất qty > stock → 422 "Tồn kho không đủ"; qty=0 → no-op; qty âm → 400
- [ ] **#39** Stock compute = SUM(movements) chính xác (KHÔNG cache, zero drift) — test thêm movement → stock tăng đúng
- [ ] **#21** Nhập sai số lượng → tạo adjustment movement (delta), KHÔNG sửa dòng cũ
- [ ] **#4** Tên SP rỗng/whitespace → 400 field error
- [ ] **#7** cost_price/sell_price âm → 400 (DB CHECK + zod); 0 OK (SP tặng)
- [ ] **#41** DELETE SP có movement → 409 (block) hoặc soft-delete
- [ ] **#58** Đổi đơn vị khi SP có movement → blocked
- [ ] **#52** cost_price=0 → warning UI, KHÔNG block create
- [ ] **#17** movements phình → query có index, không slow (EXPLAIN dùng idx)
- [ ] **#49** Audit: mỗi create/update/delete + movement có user_id/action/before/after/ts
- [ ] Tồn thấp badge đỏ khi stock<=min_stock

## Risk Assessment

| Risk                      | Likelihood | Impact   | Sev        | Mitigation                               |
| ------------------------- | ---------- | -------- | ---------- | ---------------------------------------- |
| Race xuất kho concurrent  | Med        | Critical | Critical   | `SELECT FOR UPDATE` + transaction        |
| Stock drift               | ~~High~~   | High     | ELIMINATED | Compute-on-read, no cache                |
| Movement bị sửa/xóa       | Low        | High     | High       | DB role INSERT-only, no PUT/DELETE route |
| cost_price=0 → lãi/lỗ sai | Med        | High     | High       | Warning + block POS bán (phase 03)       |
| SP orphan FK khi xóa      | Low        | High     | High       | Block delete nếu có movement             |
| Qty float artifact        | Low        | High     | High       | Integer VND + zod int + DB CHECK         |

## Security Considerations

- Auth guard mọi route. CSRF. Zod validate (no SQL injection — Prisma parameterized). Movement append-only DB role. Audit mọi thay đổi. Soft-delete tránh mất history.

## Next Steps

- → Phase 03 (Customers/Orders/Invoices) cần: product CRUD, inventory movement service (FOR UPDATE), audit helper, money utils, folder structure.
- Phase 04 dashboard cần stock compute + cost_price để tính lãi/lỗ.
