# Phase 03 — Customers, Orders & Invoices

## Context Links

- Plan: [plan.md](./plan.md)
- Phase 02: [phase-02-products-inventory.md](./phase-02-products-inventory.md)
- Scenarios: `scenario-report.md` (#2,3,6,10,12,19,20,23,24,26,27,29,40,42,43,44,52,54,55,56,57)
- Predict: `predict-report.md` (Recs 3,4,8,9,11)

## Overview

- **Priority**: P1 (phase lớn nhất)
- **Status**: pending (blocked by Phase 02)
- **Description**: CRUD customers + "Khách lẻ" default, POS (combobox KH + grid SP + auto-fill giá + keyboard flow FREEZE), **atomic transaction** (order+items+movements+audit), double-submit guard (disable btn + UNIQUE), invoice immutable (void+credit note), jsPDF A5 tiếng Việt + preview + font-fail fallback.

## Key Insights

- **Atomic `$transaction`** (predict Rec 11): order + order_items + inventory_movements + audit_logs trong 1 tx. Crash giữa chừng → rollback, KHÔNG order mồ côi (scenario #23).
- **Snapshot cost_price** vào order_item lúc bán → lãi/lỗ lịch sử chính xác dù cost_price đổi sau (scenario #40).
- **Invoice immutable** (scenario #20): sau phát hành KHÔNG edit/delete. Sửa = void + credit note + audit. DB role + BE guard.
- **Hủy đơn đã xuất kho** (scenario #19): KHÔNG xóa → movement đảo chiều (delta ngược dấu) + void invoice.
- **Double-submit** (predict Rec 9): disable button client + UNIQUE constraint trên order ref. KHÔNG key flow hệ thống.
- **POS FREEZE** khỏi Lovable regenerate (predict Rec 6): keyboard flow F2/F3/Enter/Esc trong `/pos`, hand-edit `pos-shortcuts.ts`, KHÔNG regen.
- **jsPDF font Be Vietnam Pro TTF** (scenario #26): nhúng font TTF base64, preview trước in, fallback chữ đỏ nếu font fail.
- **Walk-in "Khách lẻ"** default customer (seeded), KHÔNG cho xóa.
- **Draft localStorage** (scenario #2/#3): session expire giữa form → giữ draft SP đã thêm.

## Requirements

### Functional

- F1: CRUD customers: `{name, phone (VN normalize), address, note}`. "Khách lẻ" seeded (system flag, không xóa).
- F2: POS UI: combobox KH (search tên/SĐT, default "Khách lẻ") + grid SP (search + click thêm) + cart (qty edit, auto-fill sell_price, line total) + total + thanh toán (tiền mặt/ck).
- F3: Keyboard flow POS: F2 focus search SP, F3 focus KH, Enter thêm SP/tạo đơn, Esc hủy draft. (FREEZE.)
- F4: Tạo đơn = atomic: tạo order + order_items (snapshot cost_price) + xuất kho movements (FOR UPDATE) + audit. Validate stock.
- F5: Hủy đơn (pending/hoàn tất): void invoice + movement đảo chiều + audit. KHÔNG xóa order.
- F6: Phát hành hóa đơn → immutable. Void + credit note cho hoàn/trả.
- F7: In hóa đơn A5 (jsPDF + Be Vietnam Pro TTF) + preview + tải PDF.
- F8: List orders + filter status (pending/hoàn tất/đã hủy) + view detail.

### Non-functional

- NF1: Double-submit: disable btn + UNIQUE(order.ref).
- NF2: Zod validate, integer VND, total = SUM(lines) trong tx (scenario #55).
- NF3: Timezone UTC store, render Asia/Ho_Chi_Minh (scenario #25).
- NF4: invoice number UNIQUE + sequence (scenario #42).
- NF5: try-catch, file <200 dòng, POS module cô lập /pos.

## Architecture

### Atomic Order Transaction (predict Rec 11)

```ts
await prisma.$transaction(async (tx) => {
  // 1. Lock products + validate stock
  for (const item of items) {
    const p = await tx.$queryRaw`SELECT id FROM products WHERE id=${item.productId} FOR UPDATE`;
    const stock = await computeStock(tx, item.productId);
    if (stock < item.qty) throw new ValidationError(`Tồn kho không đủ: ${item.productName}`);
  }
  // 2. Create order
  const order = await tx.order.create({
    data: { customerId, status: "pending", total, ref: genRef(), userId },
  });
  // 3. order_items (snapshot cost_price) + movements
  for (const item of items) {
    await tx.orderItem.create({
      data: {
        orderId: order.id,
        productId: item.productId,
        qty: item.qty,
        unitPrice: item.sellPrice,
        costPriceSnapshot: item.costPrice,
      },
    });
    await tx.inventoryMovement.create({
      data: {
        productId: item.productId,
        delta: -item.qty,
        reason: "order",
        refType: "order",
        refId: order.id,
        userId,
      },
    });
  }
  // 4. Audit
  await tx.auditLog.create({
    data: {
      userId,
      action: "order_create",
      entity: "order",
      entityId: order.id,
      after: { total, items: items.length },
    },
  });
  return order;
});
```

### Invoice Immutable

- DB: invoices table no UPDATE route. After `issued_at` set, app role loses UPDATE (BE never sends UPDATE; DB role UPDATE denied).
- Void = `invoices.status='void'` + credit_note record + audit. KHÔNG mutate số tiền cũ.

### POS Keyboard Flow (FREEZE `pos-shortcuts.ts`)

```
F2   → focus ô search sản phẩm
F3   → focus ô search khách
Enter (trong search SP) → thêm vào cart
Enter (cart empty + KH chọn) → tạo đơn
Esc  → clear draft / back
```

### Data Flow — Tạo đơn

```
POS cart → draft localStorage → click "Tạo đơn" (disable btn)
  → POST /api/orders (zod: customerId, items[{productId,qty}], paymentMethod)
  → auth + CSRF + rate-limit
  → $transaction atomic (lock+validate+order+items+movements+audit)
  → UNIQUE order.ref (double-submit)
  → 201 {order, invoice?}
  → optional POST /api/orders/:id/invoice (issue)
  → clear draft
```

## Related Code Files

- **Create (BE)**: `src/routes/customers.ts`, `src/routes/orders.ts`, `src/routes/invoices.ts`, `src/services/customer-service.ts`, `src/services/order-service.ts`, `src/services/invoice-service.ts`, `src/lib/pdf.ts` (jsPDF + font), `src/schemas/customer.ts`, `src/schemas/order.ts`, Prisma `Customer`, `Order`, `OrderItem`, `Invoice`.
- **Create (FE)**: `src/pages/customers/`, `src/pages/orders/`, `src/pos/` (FREEZE: `pos-page.tsx`, `pos-shortcuts.ts`, `pos-cart.tsx`, `pos-product-grid.tsx`, `pos-customer-combobox.tsx`), `src/services/customers.ts`, `src/services/orders.ts`, `src/services/invoices.ts`, `src/lib/draft.ts` (localStorage).
- **Modify**: `prisma/schema.prisma`, `server.ts`.

## Implementation Steps

1. **Prisma models**: `Customer {id, name, phone, address, note, isSystem Bool (Khách lẻ), createdAt}`. `Order {id, customerId, status enum(pending,completed,cancelled), total BigInt, paymentMethod, ref String unique, userId, createdAt, updatedAt}`. `OrderItem {id, orderId, productId, qty BigInt, unitPrice BigInt, costPriceSnapshot BigInt}`. `Invoice {id, orderId unique, number String unique, status enum(issued,void), issuedAt, total BigInt, createdAt}`. Migration + CHECK (total>=0, qty>=0, unitPrice>=0).
2. **Seed "Khách lẻ"** customer (isSystem=true) trong seed script.
3. **customer-service/routes**: CRUD, search, phone normalize (strip spaces, +84→0), block delete isSystem.
4. **order-service** `createOrder(userId, {customerId, items, paymentMethod})`: atomic tx (lock+validate+order+items+movements+audit) như pseudocode. total = SUM(line) trong tx. ref gen `YYYYMMDD-XXXX`.
5. **order-service** `cancelOrder(orderId)`: nếu đã xuất kho → movement đảo chiều + void invoice + audit. status='cancelled'. KHÔNG delete.
6. **invoice-service** `issueInvoice(orderId)`: number sequence + UNIQUE, status='issued', total=order.total. immutable (no UPDATE path).
7. **invoice-service** `voidInvoice + creditNote`: invoice.status='void', create credit_note record, audit. KHÔNG mutate invoice.total.
8. **routes** `/api/orders`: POST (create), GET (list+filter+paginate), GET/:id, POST/:id/cancel. auth+CSRF.
9. **routes** `/api/invoices`: POST issue, GET/:id, POST/:id/void. KHÔNG PUT/DELETE.
10. **DB role**: invoices UPDATE denied sau issue (app role chỉ INSERT+SELECT; void dùng cột status trong cùng row — INSERT credit_note riêng, UPDATE status OK nếu DB role cho phép status-only; hoặc flag cột + DB CHECK).
11. **PDF** `lib/pdf.ts`: jsPDF + `addFileToVFS` Be Vietnam Pro TTF base64 + `addFont` + `setFont`. Layout A5 hóa đơn (logo NoelFoods, KH, items table, total, ngày, số HĐ). Preview `pdf.output('bloburl')` iframe. Try-catch setFont → fallback default font + warning chữ đỏ.
12. **FE customers**: list + search + form (phone normalize hint, KHÔNG block format sai #10).
13. **FE POS** `/pos` (FREEZE): layout 2 cột — trái grid SP search (F2), phải cart + KH combobox (F3) + total + btn "Tạo đơn" (Enter). Keyboard handler `pos-shortcuts.ts`. Draft localStorage (auto-save cart mỗi change).
14. **FE POS product-grid**: search + click → add cart với qty=1 + auto-fill sell_price từ product. Hiển thị stock (badge), block nếu qty>stock.
15. **FE POS customer-combobox**: default "Khách lẻ", search name/phone.
16. **FE POS submit**: disable btn khi submitting, call createOrder, on 201 → option issue invoice + preview PDF, clear draft.
17. **FE orders list/detail**: filter status, view items + invoice link + cancel button (confirm).
18. **Timezone**: BE store UTC (`createdAt @default(now())`), FE render `Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})`.
19. **cost_price=0 guard**: POS block thêm SP có costPrice=0 (scenario #52) với warning "chưa có vốn — set vốn trước".

## Todo List

- [ ] Prisma Customer + Order + OrderItem + Invoice models + migration + CHECK
- [ ] Seed "Khách lẻ" isSystem
- [ ] customer-service CRUD + phone normalize + block delete system
- [ ] order-service createOrder atomic (lock+validate+items+movements+audit+total)
- [ ] order-service cancelOrder (đảo movement + void invoice)
- [ ] invoice-service issue (sequence+UNIQUE+immutable)
- [ ] invoice-service void + credit note
- [ ] routes /api/orders + /api/invoices
- [ ] DB role invoices hardening
- [ ] lib/pdf.ts jsPDF + Be Vietnam Pro TTF + A5 layout + preview + fallback
- [ ] FE customers list + form
- [ ] FE POS /pos (FREEZE): layout 2 cột + grid + cart + combobox
- [ ] FE POS keyboard pos-shortcuts.ts (F2/F3/Enter/Esc)
- [ ] FE POS draft localStorage
- [ ] FE POS auto-fill giá + stock badge + cost_price=0 guard
- [ ] FE POS submit double-submit (disable btn)
- [ ] FE orders list + detail + cancel
- [ ] Timezone UTC store + vi-VN render

## Success Criteria (Acceptance Gates)

- [ ] **#23** Crash giữa order/audit → rollback atomic, KHÔNG order mồ côi, KHÔNG movement lệch (test kill tx giữa chừng)
- [ ] **#11** 2 đơn concurrent cùng SP, tổng qty > stock → 1 OK + 1 fail (422), stock không âm
- [ ] **#19** Hủy đơn đã xuất kho → movement đảo chiều + void invoice, KHÔNG xóa order (history còn)
- [ ] **#20** Invoice sau issue KHÔNG edit/delete được (403/405), chỉ void+credit note + audit
- [ ] **#12** Double-submit: click "Tạo đơn" 2 lần nhanh → 1 order, UNIQUE ref chặn cái 2
- [ ] **#55** total order = SUM(order_items.unitPrice\*qty) chính xác (recompute trong tx)
- [ ] **#40** costPriceSnapshot cố định = cost_price lúc bán, KHÔNG đổi khi cost_price update sau
- [ ] **#52** SP cost_price=0 → POS block + warning
- [ ] **#42** Duplicate invoice number → 500/constraint, retry không trùng
- [ ] **#26** jsPDF render dấu tiếng Việt đúng (đ ạ â), KHÔNG □□□
- [ ] **#43** Làm tròn: SUM(lines) = total, chênh = 0 đồng (integer)
- [ ] **#2/#3** Session expire giữa POS → draft localStorage còn, re-login restore
- [ ] **#25** Đơn 23:59 vs 00:01 → render ngày đúng Asia/Ho_Chi_Minh
- [ ] **#10** SĐT sai format → warning KHÔNG block
- [ ] POS keyboard flow F2/F3/Enter/Esc hoạt động
- [ ] "Khách lẻ" default POS, không xóa được

## Risk Assessment

| Risk                     | Likelihood | Impact   | Sev      | Mitigation                            |
| ------------------------ | ---------- | -------- | -------- | ------------------------------------- |
| Crash giữa transaction   | Low        | Critical | Critical | `$transaction` atomic rollback        |
| Race xuất kho            | Med        | Critical | Critical | FOR UPDATE row lock                   |
| Invoice bị sửa           | Low        | Critical | Critical | Immutable + DB role + no UPDATE route |
| Hủy đơn mất tồn          | Med        | High     | High     | Đảo movement + void invoice           |
| Double-submit dup order  | Med        | High     | High     | Disable btn + UNIQUE ref              |
| jsPDF mất dấu TV         | Med        | High     | High     | TTF nhúng + fallback chữ đỏ           |
| Lovable regen phá POS    | Med        | High     | High     | /pos FREEZE + git + hand-edit         |
| cost_price snapshot lệch | Low        | High     | High     | Snapshot lúc bán, KHÔNG sync          |
| Draft mất khi refresh    | Med        | Med      | Med      | localStorage auto-save                |
| Timezone sai ngày BC     | Med        | High     | High     | UTC store + vi-VN render              |

## Security Considerations

- Auth + CSRF mọi route. Zod validate. Invoice immutable (DB role + BE). Audit mọi order/invoice action. No SQL injection (Prisma). PDF không inject HTML. POS freeze khỏi regen (code review gate).

## Next Steps

- → Phase 04 dashboard cần: orders (doanh thu/lãi gộp), order_items costPriceSnapshot (lãi/lỗ), products stock (SP sắp hết), movements (dòng tiền).
- Phase 05 backup/ops chạy song song.
