# Phase 03 — Customers, Orders & Invoices (POS core)

## Context Links

- Design: `plans/260625-noelfoods-crm-brainstorm/brainstorm-summary.md` (Data Model Customer/Order/OrderItem/Invoice, createOrder atomic sequence)
- Research 1: `plans/260625-noelfoods-crm/research/researcher-01-tanstack-backend.md` §6 (Prisma $tx FOR UPDATE)
- Research 2: `plans/260625-noelfoods-crm/research/researcher-02-domain-patterns.md` §3 (invoice sequence gap-free), §4 (void + credit note), §5 (pdfmake vi)
- Scenario gates: #2,#3,#6,#11,#12,#19,#20,#23,#24,#26,#27,#40,#42,#43,#53,#54,#55,#56,#57
- Codebase: `src/routes/ban-hang.tsx` (**FREEZE** workflow), `src/routes/don-hang.tsx`, `src/routes/hoa-don.tsx`, `src/routes/khach-hang.tsx`, `src/lib/mock-orders.ts`, `src/lib/draft-storage.ts` (Phase 01)

## Overview

- **Priority**: P1
- **Status**: ✅ done
- **Effort**: 28h (phase lớn nhất)
- **Mô tả**: Customer (table + FK, seed "Khách lẻ"). Order + OrderItem (costPriceSnapshot). **Atomic createOrder** ($tx + SELECT FOR UPDATE product → Order + Items + InventoryMovement(-qty) + Invoice + AuditLog). Invoice immutable + số liên tục gap-free + void + credit note. **pdfmake** A5 vi (dấu tiếng Việt). POS error/restore (draft localStorage TTL 4h, giữ state khi lỗi, toast VN, invalidate query sau createOrder, refetch tồn kho real-time). **FREEZE** `ban-hang.tsx`. Connect `don-hang`/`hoa-don`/`khach-hang`.

## Key Insights

- `ban-hang.tsx` workflow đã scaffold (UI hoàn chỉnh) → **FREEZE**, chỉ thay data layer (mock → server fn). KHÔNG đổi UX.
- Atomic createOrder = 1 `prisma.$transaction` bao: lock products (SELECT FOR UPDATE) → validate stock → insert Order + OrderItems(snapshot) → InventoryMovement(-qty each) → Invoice (sequence gap-free) → AuditLog. Tx NGẮN: validate/parse input TRƯỚC tx, KHÔNG await HTTP/email trong tx.
- Invoice số liên tục = `InvoiceSequence` row per year + `SELECT FOR UPDATE` counter (KHÔNG dùng Postgres SEQUENCE — có gap). Gap-free cần cho kê khai GTGT pháp lý.
- costPriceSnapshot trong OrderItem = immune đổi giá Product (feature, không bug #40). COGS Phase 04 = SUM(qty × snapshot).
- pdfmake UTF-8 sẵn (VFS fonts) → dấu tiếng Việt OK (#26). jsPDF cần embed TTF base64 thủ công → phức tạp hơn. Chốt pdfmake.
- Draft localStorage TTL 4h (helper Phase 01) — khôi phục form sau refresh/crash mạng (#2,#3,#24).
- Refetch tồn kho real-time: sau createOrder success → `queryClient.invalidateQueries(["stock"])` → POS cart cập nhật tồn còn.
- "Khách lẻ" walk-in = Customer seed (id cố định) cho POS bán không cần tên KH.

## Requirements

### Functional

- F1: CRUD Customer (create/read/update/soft-delete). Validate name non-empty, phone VN format warning (non-blocking #10). Seed "Khách lẻ".
- F2: POS `createOrder({customerId, items[], payment, paymentMethod, vatPct, note})` atomic.
- F3: OrderItem snapshot: name, unit, price (salePrice), **costPriceSnapshot** tại thời điểm bán.
- F4: InventoryMovement(-qty) per item trong tx, reason=sale, refType=Order, refId=order.id.
- F5: Invoice tự tạo trong tx: số liên tục gap-free (HDYY-NNNNNN), status=valid, orderId unique.
- F6: Validate stock trong tx: nếu qty > tồn → rollback toàn bộ + error rõ (chỉ còn X).
- F7: Danh sách đơn (`getOrders` filter status/date/customer), chi tiết đơn (`getOrder`).
- F8: Hủy đơn sau khi đã trừ tồn → đảo movement (+qty, reason=return) + void invoice + AuditLog (KHÔNG xóa #19).
- F9: Invoice immutable: KHÔNG edit/delete sau phát hành. Void (status=void, voidedAt, voidReason) + AuditLog.
- F10: Credit note: invoice mới (số liên tục mới) parentInvoiceId trỏ voided invoice — điều chỉnh giảm.
- F11: PDF invoice A5 vi: `generateInvoicePDF(invoice, order)` pdfmake, font Be Vietnam Pro (self-host Phase 01), dấu tiếng Việt đúng (#26).
- F12: POS draft: lưu cart state localStorage TTL 4h; restore sau refresh; clear sau createOrder success; warning 5ph trước timeout session (#2).
- F13: POS UX lỗi mạng: giữ form state, toast VN rõ, KHÔNG duplicate (disable button + idempotency key #12), retry indicator (#24).

### Non-functional

- NF1: Money Int VND, CHECK > 0.
- NF2: Tx NGẮN — parse/validate input trước `prisma.$transaction`, chỉ DB write trong tx.
- NF3: SELECT FOR UPDATE product trong tx (chống race #11).
- NF4: Invoice code unique constraint + sequence gap-free (FOR UPDATE counter).
- NF5: pdfmake lazy-load (bundle size) — dynamic import khi cần PDF.
- NF6: `<200 dòng/file` — tách: `orders.ts` (CRUD list/detail), `pos.ts` (createOrder atomic), `invoices.ts` (list/void/credit), `pdf-invoice.ts` (pdfmake), `customer-service.ts`, `order-service.ts`, `invoice-service.ts`.
- NF7: TanStack Query: invalidate `["stock"]`, `["orders"]`, `["invoices"]` sau mutation.
- NF8: escapeHtml render mọi user input (name, address, phone, note).

## Architecture

```
ban-hang.tsx (FREEZE)
  ├─ loader: getProducts + getStockLevels + getCustomers (cart data)
  ├─ TanStack Query: ["products"],["stock"],["customers"]
  ├─ draft-storage.ts: cart state localStorage TTL 4h
  ├─ useMutation createOrder → pos.createOrder server fn
  │     └─ prisma.$transaction:
  │          SELECT FOR UPDATE products WHERE id IN (...)
  │          validate stock; INSERT Order + OrderItems (snapshot)
  │          INSERT InventoryMovement(-qty) per item
  │          generateInvoiceNumber (FOR UPDATE InvoiceSequence)
  │          INSERT Invoice + AuditLog
  │     on success: invalidate ["stock"],["orders"],["invoices"]; clearDraft
  │     on error: GIỮ form, toast VN, KHÔNG clear draft
  └─ download PDF: generateInvoicePDF (pdfmake lazy)
hoa-don.tsx: list invoices, void action, credit note, PDF download
don-hang.tsx: list orders, detail, cancel (đảo movement + void invoice)
khach-hang.tsx: CRUD customers
```

## Related Code Files

**Modify**:

- `prisma/schema.prisma` — append Customer, Order, OrderItem, Invoice, InvoiceSequence (research 2 §3,§10), enums. Migration 3.
- `src/routes/ban-hang.tsx` — **FREEZE workflow**: chỉ thay mock import → loader + TanStack Query; wire createOrder mutation; draft-storage; invalidate + refetch; toast VN. KHÔNG đổi layout/UX.
- `src/routes/don-hang.tsx` — loader getOrders; table; detail drawer; cancel action.
- `src/routes/hoa-don.tsx` — loader getInvoices; table; void modal; credit note modal; PDF download button.
- `src/routes/khach-hang.tsx` — loader getCustomers; CRUD form.
- `prisma/seed.ts` — seed "Khách lẻ" Customer (walk-in, name cố định).
- `src/lib/mock-orders.ts` — mark deprecated, xóa cuối phase khi UI đầy DB.

**Create**:

- `src/server/customers.ts` — server fns: `getCustomers`, `createCustomer`, `updateCustomer`, `deactivateCustomer`
- `src/server/customer-service.ts` — validate, normalize phone VN
- `src/server/orders.ts` — `getOrders` (filter), `getOrder` (detail), `cancelOrder` (đảo movement + void invoice)
- `src/server/pos.ts` — `createOrder` atomic ($tx FOR UPDATE) — **core**
- `src/server/invoices.ts` — `getInvoices`, `getInvoice`, `voidInvoice`, `createCreditNote`
- `src/server/order-service.ts` — pure: `validateOrderInput`, `generateOrderCode`, `computeOrderTotal`
- `src/server/invoice-service.ts` — `generateInvoiceNumber(tx)` (FOR UPDATE InvoiceSequence), `formatInvoiceNumber`
- `src/lib/pdf-invoice.ts` — pdfmake A5 vi, Be Vietnam Pro fonts (base64 VFS hoặc fetch lazy)
- `src/lib/draft-storage.ts` — (Phase 01 đã scaffold) extend keys `pos-cart`, TTL 4h, warning helper
- `src/lib/types.ts` — append: `CustomerDTO`, `OrderDTO`, `OrderItemDTO`, `InvoiceDTO`, `CreateOrderInput`

**Delete**:

- `src/lib/mock-orders.ts` — xóa CUỐI phase (sau khi `ban-hang`/`don-hang`/`hoa-don` chạy DB-backed).

## Implementation Steps

1. **Migration 3** `bunx prisma migrate dev --name customers_orders_invoices`:
   ```prisma
   model Customer { id Int @id @default(autoincrement()) name String phone String address String? note String? active Boolean @default(true) createdAt DateTime @default(now()) orders Order[] @@index([phone]) @@index([active]) }
   model Order {
     id Int @id @default(autoincrement()) code String @unique
     customerId Int; customer Customer @relation(fields:[customerId],references:[id])
     date DateTime; status OrderStatus @default(PROCESSING)
     payment PaymentStatus; paymentMethod PaymentMethod
     vatPct Int @default(0); note String?
     createdBy Int; user User @relation(fields:[createdBy],references:[id])
     createdAt DateTime @default(now())
     items OrderItem[]; invoice Invoice?
     @@index([date]) @@index([status]) @@index([customerId])
   }
   enum OrderStatus { PROCESSING DONE CANCELLED }
   enum PaymentStatus { PAID DEBT }
   enum PaymentMethod { CASH TRANSFER }
   model OrderItem {
     id Int @id @default(autoincrement()) orderId Int; order Order @relation(fields:[orderId],references:[id])
     productId Int; product Product @relation(fields:[productId],references:[id])
     name String; qty Int; unit String; price Int; costPriceSnapshot Int
     @@index([orderId]) @@index([productId])
   }
   model Invoice {
     id Int @id @default(autoincrement()) code String @unique
     orderId Int @unique; order Order @relation(fields:[orderId],references:[id])
     issuedAt DateTime @default(now()) status InvoiceStatus @default(VALID)
     voidedAt DateTime? voidReason String?
     parentInvoiceId Int?; parentInvoice Invoice? @relation("CreditNotes", fields:[parentInvoiceId], references:[id])
     creditNotes Invoice[] @relation("CreditNotes")
     createdAt DateTime @default(now())
     @@index([issuedAt]) @@index([orderId])
   }
   enum InvoiceStatus { VALID VOID }
   model InvoiceSequence { id Int @id @default(1) year Int @unique nextNumber Int @default(1) updatedAt DateTime @updatedAt @@unique([year]) }
   ```
2. **Shared types** `src/lib/types.ts`: DTOs + `CreateOrderInput {customerId, items[{productId, qty, price}], payment, paymentMethod, vatPct?, note?}`.
3. **customer-service.ts**: validate name non-empty; normalize phone VN (strip spaces, +84→0, warning không block #10).
4. **order-service.ts**: `validateOrderInput` (items non-empty, qty>0, price>0); `generateOrderCode` (DH-NNNN, unique check); `computeOrderTotal(items, vatPct)`.
5. **invoice-service.ts** (research 2 §3):
   ```typescript
   export async function generateInvoiceNumber(tx: PrismaTransaction) {
     const year = new Date().getFullYear();
     const seq = await tx.invoiceSequence.findUnique({ where: { year } });
     if (!seq) {
       const n = await tx.invoiceSequence.create({ data: { year, nextNumber: 2 } });
       return formatInvoiceNumber(year, 1);
     }
     const updated = await tx.invoiceSequence.update({
       where: { year },
       data: { nextNumber: { increment: 1 } },
     });
     return formatInvoiceNumber(year, updated.nextNumber - 1);
   }
   const formatInvoiceNumber = (year: number, num: number) =>
     `HD${String(year).slice(-2)}-${String(num).padStart(6, "0")}`;
   ```
   **Note**: `findUnique` KHÔNG lock → dùng `$queryRaw SELECT ... FOR UPDATE` trên InvoiceSequence để gap-free thực sự (verify research 2 §3 lock). Hoặc `SELECT ... FOR UPDATE` raw.
6. **createOrder atomic** `src/server/pos.ts` (research 1 §6 + research 2 §3):
   ```typescript
   export const createOrder = createServerFn({ method:"POST" }).middleware([withAuth])
     .validator(validateOrderInput)
     .handler(async ({ data, context }) => {
       const userId = context.user.id;
       return prisma.$transaction(async (tx) => {
         // 1. SELECT FOR UPDATE products (lock tồn, chống race #11)
         const ids = data.items.map(i => i.productId);
         const products = await tx.$queryRaw`SELECT id, name, unit, "costPrice", "salePrice" FROM "Product" WHERE id IN (${Prisma.join(ids)}) FOR UPDATE`;
         // 2. Validate stock (compute tồn tới thời điểm lock)
         for (const item of data.items) {
           const stock = await computeStockAtTx(tx, item.productId); // SUM(delta)
           if (item.qty > stock) throw new Error(`Tồn kho không đủ: ${item.name} chỉ còn ${stock}`);
         }
         // 3. Insert Order + OrderItems (snapshot)
         const order = await tx.order.create({ data: { code: await generateOrderCode(tx), customerId:data.customerId, date:new Date(), payment:data.payment, paymentMethod:data.paymentMethod, vatPct:data.vatPct??0, note:data.note, createdBy:userId, items:{ create: data.items.map(i => ({ productId:i.productId, name: <productName>, qty:i.qty, unit:<unit>, price:i.price, costPriceSnapshot:<costPrice> })) } } });
         // 4. InventoryMovement(-qty) per item
         await tx.inventoryMovement.createMany({ data: data.items.map(i => ({ productId:i.productId, delta:-i.qty, reason:"sale", refType:"Order", refId:order.id, createdBy:userId })) });
         // 5. Invoice gap-free
         const code = await generateInvoiceNumber(tx);
         const invoice = await tx.invoice.create({ data:{ code, orderId:order.id, issuedAt:new Date(), status:"VALID" } });
         // 6. AuditLog
         await tx.auditLog.create({ data:{ userId, action:"CREATE_ORDER", entity:"Order", entityId:order.id, after:{ orderId:order.id, invoiceId:invoice.id } } });
         return { ok:true, orderId:order.id, invoiceCode:code };
       });
     });
   ```
   **Snapshot**: name/unit/costPrice/salePrice lấy từ products lock (bước 1) — KHÔNG tin input client.
7. **cancelOrder** `src/server/orders.ts` (Scenario #19):
   ```typescript
   export const cancelOrder = createServerFn({ method: "POST" })
     .middleware([withAuth])
     .handler(async ({ data }) => {
       return prisma.$transaction(async (tx) => {
         const order = await tx.order.findUniqueOrThrow({
           where: { id: data.orderId },
           include: { items: true, invoice: true },
         });
         if (order.status === "CANCELLED") throw new Error("Đơn đã hủy");
         // Đảo movement (+qty) per item
         await tx.inventoryMovement.createMany({
           data: order.items.map((i) => ({
             productId: i.productId,
             delta: i.qty,
             reason: "return",
             refType: "Order",
             refId: order.id,
             createdBy: userId,
           })),
         });
         // Update order status
         await tx.order.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
         // Void invoice nếu có
         if (order.invoice && order.invoice.status === "VALID")
           await tx.invoice.update({
             where: { id: order.invoice.id },
             data: { status: "VOID", voidedAt: new Date(), voidReason: data.reason ?? "Hủy đơn" },
           });
         await tx.auditLog.create({
           data: {
             userId,
             action: "CANCEL_ORDER",
             entity: "Order",
             entityId: order.id,
             before: { status: order.status },
             after: { status: "CANCELLED" },
           },
         });
       });
     });
   ```
8. **voidInvoice + createCreditNote** `src/server/invoices.ts` (research 2 §4): void mark status (KHÔNG delete) + AuditLog; credit note = invoice mới parentInvoiceId + AuditLog.
9. **PDF** `src/lib/pdf-invoice.ts` (research 2 §5 pdfmake):
   ```typescript
   import pdfMake from "pdfmake/build/pdfmake";
   import pdfFonts from "pdfmake/build/vfs_fonts";
   pdfMake.vfs = pdfFonts.pdfMake.vfs;
   // Be Vietnam Pro base64 (build-time convert TTF→base64, hoặc fetch lazy từ /public/fonts)
   pdfMake.fonts = {
     BeVietnamPro: { normal: "BeVietnamPro-Regular.ttf", bold: "BeVietnamPro-Bold.ttf" },
   };
   export function generateInvoicePDF(invoice, order) {
     const doc = {
       content: [
         { text: "HÓA ĐƠN GIÁ TRỊ GIA TĂNG", style: "header" },
         { text: `Số: ${invoice.code}` },
         { text: `Ngày: ${formatDateVi(invoice.issuedAt)}` },
         { text: `Khách hàng: ${order.customer.name}` },
         { text: `Điện thoại: ${order.customer.phone}` },
         {
           table: {
             body: [
               ["STT", "Tên", "SL", "Đơn giá", "Tồng"],
               ...order.items.map((i, n) => [
                 String(n + 1),
                 i.name,
                 String(i.qty),
                 formatVnd(i.price),
                 formatVnd(i.qty * i.price),
               ]),
             ],
           },
         },
         { text: `Tổng cộng: ${formatVnd(computeOrderTotal(order))}`, bold: true },
       ],
       defaultStyle: { font: "BeVietnamPro" },
       pageSize: "A5",
     };
     return pdfMake.createPdf(doc);
   }
   // dynamic import trong route: const { generateInvoicePDF } = await import("../lib/pdf-invoice");
   ```
10. **ban-hang.tsx wiring** (FREEZE workflow):
    - `loader: async () => Promise.all([getProducts(), getStockLevels(), getCustomers()])`.
    - Cart state: `useQuery(["products"])` + local cart; persist `draft-storage.setDraft("pos-cart", cart, 4h)`.
    - Session warning 5ph trước timeout (#2): check `getSession` expiry, show modal re-login, GIỮ draft.
    - `useMutation createOrder`: onMutate disable button + idempotency key (crypto.randomUUID, #12); onError toast VN "Lỗi mạng, đơn chưa tạo — giữ giỏ hàng" GIỮ form (#24); onSuccess `queryClient.invalidateQueries(["stock"],["orders"],["invoices"])` + clearDraft + toast "Tạo đơn thành công HD..." + offer PDF download.
    - Double-submit guard: button disabled while pending + idempotency key gửi trong request (server check cache/dedup — optional, button-disable đủ cho 1 admin).
11. **Routes wiring**: `don-hang.tsx` (getOrders filter, cancel action), `hoa-don.tsx` (getInvoices, void/credit modals, PDF download), `khach-hang.tsx` (CRUD).
12. **Refetch tồn kho real-time**: sau createOrder success, `["stock"]` invalidated → cart POS hiển thị tồn mới (nếu SP hết → disable add).
13. **escapeHtml** mọi render name/address/phone/note (#8 XSS).
14. **Delete mock-orders.ts** cuối phase sau verify UI DB-backed.

## Todo List

- [x] Migration 3 (Customer/Order/OrderItem/Invoice/InvoiceSequence)
- [x] src/lib/types.ts append DTOs + CreateOrderInput
- [x] src/server/customer-service.ts + customers.ts
- [x] src/server/order-service.ts (validate, code, total)
- [x] src/server/invoice-service.ts (gap-free FOR UPDATE)
- [x] src/server/pos.ts createOrder atomic ($tx)
- [x] src/server/orders.ts getOrders/getOrder/cancelOrder
- [x] src/server/invoices.ts voidInvoice/createCreditNote
- [x] src/lib/pdf-invoice.ts pdfmake A5 vi + fonts
- [x] seed "Khách lẻ" Customer
- [x] src/routes/ban-hang.tsx wiring (loader, Query, draft, mutation, invalidate, toast)
- [x] Double-submit guard + idempotency
- [x] Session warning 5ph + re-login modal
- [x] src/routes/don-hang.tsx + cancel action
- [x] src/routes/hoa-don.tsx + void/credit + PDF download
- [x] src/routes/khach-hang.tsx CRUD
- [x] escapeHtml audit render
- [x] Delete mock-orders.ts

## Success Criteria (Scenario Gates)

- **#2**: Session hết hạn giữa nhập đơn → modal re-login, draft cart còn (localStorage TTL).
- **#3**: Refresh/clear cookie giữa form → draft khôi phục, KHÔNG mất SP đã thêm.
- **#6**: Qty > tồn → block trong tx + error "chỉ còn X"; qty=0 no-op.
- **#11**: 2 tab concurrent createOrder cùng SP → tx + FOR UPDATE, tồn KHÔNG âm. Test: 2 request song song, verify stock cuối = initial − (q1+q2).
- **#12**: Click "Tạo đơn" 2 lần nhanh → 1 order tạo (button disable + idempotency).
- **#19**: Hủy đơn đã trừ tồn → movement đảo (+qty reason=return) + void invoice, KHÔNG xóa.
- **#20**: Invoice phát hành → cố sửa giá/tổng → block (immutable, chỉ void+credit).
- **#23**: Crash giữa tx → rollback toàn bộ, KHÔNG order mồ côi / movement mồ côi. Test: throw giữa tx → verify 0 row.
- **#24**: Mạng yếu timeout → GIỮ form, toast VN, KHÔNG duplicate.
- **#26**: PDF dấu tiếng Việt (á ạ ờ) render đúng, KHÔNG □□□.
- **#27**: Print layout A5 test Chrome + Firefox.
- **#40**: costPriceSnapshot cố định — đổi Product.costPrice sau → OrderItem cũ KHÔNG đổi (verify).
- **#42**: Duplicate invoice number → unique constraint block + sequence gap-free (test 2 concurrent → 2 số khác nhau liên tiếp).
- **#43**: VND rounding — tổng line = tổng order (computeOrderTotal consistent).
- **#53**: Bán dưới vốn → warning đỏ, cho phép (ghi nhận lỗ).
- **#54**: Refund sau hóa đơn → movement return + void/credit note, KHÔNG xóa lịch sử.
- **#55**: Tổng order = SUM(OrderItem.qty×price) recompute consistent (test sau add/remove line).
- **#56**: VAT 0/8/10% — snapshot vatPct vào Order; hóa đơn mới dùng % hiện tại.
- **#57**: KH thanh toán thiếu (DEBT) → track, báo cáo công nợ Phase 04.
- createOrder atomic: 1 tx thành công → Order+Items+Movements+Invoice+AuditLog đều có; fail → 0 row mồ côi.
- POS refetch tồn kho real-time sau createOrder (invalidate ["stock"]).
- PDF download hoạt động, dấu vi đúng.

## Risk Assessment

| Risk                                        | Sev      | Likelihood | Mitigation                                                         |
| ------------------------------------------- | -------- | ---------- | ------------------------------------------------------------------ |
| Race tồn kho concurrent (#11)               | Critical | Med        | $tx + SELECT FOR UPDATE product; test 2 request song song          |
| Crash giữa tx (#23)                         | Critical | Low        | toàn bộ 1 $transaction, rollback atomic; test throw giữa           |
| Invoice duplicate / gap (#42)               | High     | Low        | unique constraint + FOR UPDATE InvoiceSequence; test concurrent    |
| pdfmake bundle size phình                   | Med      | High       | dynamic import khi cần PDF; font base64 lazy/fetch                 |
| Be Vietnam Pro base64 cho pdfmake           | Med      | Med        | convert TTF→base64 build-time, hoặc fetch từ /public/fonts runtime |
| FOR UPDATE + compute stock (SUM delta) chậm | Med      | Low        | index (productId, createdAt); tx ngắn                              |
| Draft localStorage leak PII                 | Med      | Low        | KHÔNG lưu PII nhạy (phone) trong draft; chỉ cart items             |
| Cookie read-after-set (Phase 01 note)       | Low      | —          | createOrder đọc cookie session đã set từ login trước               |

## Security Considerations

- createOrder `.middleware([withAuth])`; createdBy = context.user.id (audit who #49).
- Validate input zod (qty>0, price>0, customerId tồn tại) — chống input extremes.
- Snapshot name/unit/costPrice/salePrice từ DB lock (bước 1 tx) — KHÔNG tin client (chống giá âm/giả mạo).
- escapeHtml render name/address/phone/note (XSS #8).
- Invoice immutable (void + credit note, KHÔNG edit/delete) — pháp lý kê khai GTGT.
- AuditLog mọi action (CREATE_ORDER, CANCEL_ORDER, VOID_INVOICE, CREATE_CREDIT_NOTE) — who/when/before/after (#49).
- PII khách (phone, address #48): escape render, KHÔNG log full, draft KHÔNG chứa PII.
- Idempotency key chống double-submit (#12).
- PDF không chèn raw user input không escape (pdfmake escape mặc định, verify).

## Next Steps

- Phase 03 pass → Phase 04 (dashboard P&L) đọc Order/OrderItem/Invoice.
- COGS Phase 04 = SUM(OrderItem.qty × costPriceSnapshot) — sẵn sàng.
- Refund/credit note flow đầy đủ — Phase 04 track công nợ (DEBT).
- PDF template refine (logo, chữ ký) — optional Phase 05.
- Idempotency: nếu >1 user sau → cần dedup server-side cache (Phase 05 role mgmt).
