# Phase 02 — Products & Inventory

## Context Links

- Design: `plans/260625-noelfoods-crm-brainstorm/brainstorm-summary.md` (Data Model Product/Category/Unit/InventoryMovement, migration adapter)
- Research 2: `plans/260625-noelfoods-crm/research/researcher-02-domain-patterns.md` §1 (compute-on-read), §2 (hao hụt adjustment), §10 (schema)
- Scenario gates: #4,#5,#6,#7,#9,#15,#17,#21,#41,#58
- Codebase: `src/lib/mock-products.ts`, `src/routes/hang-hoa.tsx`, `src/routes/ton-kho.tsx`

## Overview

- **Priority**: P1
- **Status**: ✅ done — migration, server fns, seed, AND route rewire (hang-hoa + ton-kho) complete. Only movement history drawer deferred to Phase 03.
- **Effort**: 16h
- **Mô tả**: DB-backed Product/Category/Unit (thay mock union cố định). InventoryMovement append-only, compute-on-read (SUM delta GROUP BY productId). Hao hụt/rã đông adjustment (reason=adjustment). CRUD server fns. Connect `hang-hoa` + `ton-kho` routes với loader + TanStack Query + skeleton. **Adapter pattern**: server fn trả shape giống mock ban đầu (UI ít đổi).

## Key Insights

- `src/lib/mock-products.ts` có shape dữ liệu (sku, name, price, stock, category, unit, emoji) → server fn Phase 02 trả cùng shape để route không phải refactor lớn. Sau refactor UI đọc movements.
- Compute-on-read = 1 query `groupBy([productId], _sum delta)` + 1 query products → map. **KHÔNG** SUM per-product (N+1). Index `@@index([productId, createdAt])` tăng tốc.
- Tồn kho thực = `SUM(delta)`. Stock hiện tại trên Product KHÔNG có field `stock` (drift risk) — chỉ `minStock` (alert). Đây là feature (zero drift).
- Category/Unit DB-backed (KHÔNG union enum cố định) → thêm/sửa được ở UI.
- Hao hụt/rã đông = movement delta âm + `reason=adjustment` + refType=Adjustment. **KHÔNG** hard-edit movement (append-only).
- Soft-delete Product (`active=false`) — KHÔNG hard delete (orphan FK khi có OrderItem, Scenario #41).

## Requirements

### Functional

- F1: CRUD Product (create/read/update/soft-delete). Validate: name/sku non-empty, costPrice>0, salePrice>0 (Scenario #4,#7).
- F2: CRUD Category, CRUD Unit.
- F3: Tồn kho compute-on-read: `getStockLevels()` trả mảng `{productId, stock, minStock}`.
- F4: Lịch sử movement 1 product: `getProductMovements(productId)`.
- F5: Hao hụt adjustment: `recordAdjustment({productId, qty, reason, note})` — validate qty ≤ tồn hiện tại, delta âm.
- F6: Nhập kho ban đầu: `recordInitialStock(productId, qty)` — reason=initial.
- F7: Kiểm tra bán dưới vốn / cost=0 warning (Scenario #52) — server fn trả warning, KHÔNG block.
- F8: Unicode tiếng Việt + emoji lưu UTF-8 đúng (Scenario #5).

### Non-functional

- NF1: Money Int VND, CHECK > 0 ở DB.
- NF2: Append-only movement — `InventoryService` chỉ expose `recordMovement` (INSERT), KHÔNG update/delete.
- NF3: Tất cả server fn `.middleware([withAuth])` (Phase 01).
- NF4: `<200 dòng/file` — tách `products.ts` (CRUD), `inventory.ts` (movement queries), `inventory-service.ts` (append-only guard).
- NF5: TanStack Query loader pattern: route `loader` SSR + `useQuery` cache; skeleton khi loading.
- NF6: SQL injection (Scenario #9): Prisma parameterized, validate input. Search field dùng Prisma `contains` (parameterized).

## Architecture

```
hang-hoa.tsx (loader: getProducts) ── TanStack Query ── getProducts (server fn, withAuth)
                                                                  └─ prisma.product.findMany
ton-kho.tsx (loader: getStockLevels) ── getStockLevels
            └─ prisma.inventoryMovement.groupBy([productId], _sum delta) + product.findMany
recordAdjustment (mutation) ── inventory-service.recordMovement (INSERT only)
```

## Related Code Files

**Modify**:

- `prisma/schema.prisma` — append Product, Category, Unit, InventoryMovement (research 2 §10), enum MovementReason. Migration 2.
- `src/routes/hang-hoa.tsx` — loader + TanStack Query thay mock import; skeleton; form CRUD; escape render.
- `src/routes/ton-kho.tsx` — loader getStockLevels; table + low-stock highlight (stock<minStock); adjustment modal.
- `src/lib/mock-products.ts` — **KHÔNG xóa** Phase 02 (adapter tham chiếu shape); mark deprecated comment. Phase 03+ xóa.
- `package.json` — verify no new dep (Prisma đủ).

**Create**:

- `src/server/products.ts` — server fns: `getProducts`, `getProduct`, `createProduct`, `updateProduct`, `deactivateProduct` (soft-delete), `getCategories`, `getUnits`, `createCategory`, `createUnit`
- `src/server/inventory.ts` — server fns: `getStockLevels`, `getProductMovements`, `recordAdjustment`, `recordInitialStock`
- `src/server/inventory-service.ts` — `InventoryService.recordMovement` (INSERT only, no update/delete methods); validate delta không vượt tồn (cho adjustment âm)
- `src/server/product-service.ts` — pure: `validateProduct(input)`, `computeProductShape(row)` (adapter mock shape)
- `src/lib/types.ts` — shared TS types: `ProductDTO`, `StockLevel`, `MovementDTO`, `Category`, `Unit` (client + server dùng chung)

**Delete**: (Phase 02 giữ mock tạm; xóa Phase 03 khi UI đầy DB-backed)

## Implementation Steps

1. **Migration 2** `bunx prisma migrate dev --name products_inventory`:
   ```prisma
   model Category { id Int @id @default(autoincrement()) name String @unique active Boolean @default(true) products Product[] createdAt DateTime @default(now()) }
   model Unit { id Int @id @default(autoincrement()) name String @unique active Boolean @default(true) products Product[] createdAt DateTime @default(now()) }
   model Product {
     id Int @id @default(autoincrement())
     sku String @unique
     name String
     categoryId Int; category Category @relation(fields:[categoryId],references:[id])
     unitId Int; unit Unit @relation(fields:[unitId],references:[id])
     costPrice Int; salePrice Int
     imageEmoji String?
     active Boolean @default(true)
     minStock Int @default(0)
     createdAt DateTime @default(now())
     orderItems OrderItem[]; inventoryMovements InventoryMovement[]
     @@index([sku]) @@index([categoryId]) @@index([active])
     @@check(raw: "costPrice > 0") @@check(raw: "salePrice > 0")
   }
   model InventoryMovement {
     id Int @id @id @default(autoincrement())
     productId Int; product Product @relation(fields:[productId],references:[id])
     delta Int; reason MovementReason
     refType String?; refId Int?
     createdAt DateTime @default(now())
     createdBy Int?; user User? @relation(fields:[createdBy],references:[id])
     @@index([productId, createdAt]) @@index([createdAt])
   }
   enum MovementReason { initial sale return adjustment transfer }
   ```
2. **Shared types** `src/lib/types.ts`: `ProductDTO {id, sku, name, category, unit, costPrice, salePrice, imageEmoji, active, minStock}`, `StockLevel {productId, stock, minStock, name, sku}`, `MovementDTO`. Shape `ProductDTO` khớp mock để adapter mượt.
3. **product-service.ts**: `validateProduct` (name/sku trim non-empty → Scenario #4; price >0 → #7); `computeProductShape` map Prisma row → DTO (adapter).
4. **inventory-service.ts** (append-only guard, research 2 §1):
   ```typescript
   export class InventoryService {
     static async recordMovement(data: { productId; delta; reason; refType?; refId?; userId }) {
       if (data.delta < 0) {
         const stock = await getCurrentStock(data.productId);
         if (Math.abs(data.delta) > stock)
           throw new Error(`Không thể trừ ${Math.abs(data.delta)}, chỉ còn ${stock}`);
       }
       return prisma.inventoryMovement.create({ data: { ...data, createdAt: new Date() } });
     }
     // KHÔNG update/delete methods
   }
   ```
5. **products.ts server fns** (`.middleware([withAuth])`):
   ```typescript
   export const getProducts = createServerFn({ method: "GET" })
     .middleware([withAuth])
     .handler(async () => {
       const rows = await prisma.product.findMany({
         where: { active: true },
         include: { category: true, unit: true },
         orderBy: { name: "asc" },
       });
       return rows.map(computeProductShape); // adapter mock shape
     });
   // createProduct, updateProduct (validator zod), deactivateProduct (soft-delete)
   ```
6. **inventory.ts server fns**:
   ```typescript
   export const getStockLevels = createServerFn({ method: "GET" })
     .middleware([withAuth])
     .handler(async () => {
       const movements = await prisma.inventoryMovement.groupBy({
         by: ["productId"],
         _sum: { delta: true },
       });
       const stockMap = new Map(movements.map((m) => [m.productId, m._sum.delta ?? 0]));
       const products = await prisma.product.findMany({
         where: { active: true },
         select: { id: true, sku: true, name: true, minStock: true },
       });
       return products.map((p) => ({
         productId: p.id,
         name: p.name,
         sku: p.sku,
         stock: stockMap.get(p.id) ?? 0,
         minStock: p.minStock,
       }));
     });
   // getProductMovements(productId) — include product + user
   // recordAdjustment({productId, qty, reason, note}) → validate qty ≤ stock → InventoryService.recordMovement delta=-qty reason=adjustment
   // recordInitialStock({productId, qty}) → reason=initial
   ```
7. **Seed catalog** `prisma/seed.ts` (extend): seed Category (Cá, Tôm, Mực, Chả cá...), Unit (kg, hộp, túi, gói), sample Products từ mock (adapter — copy mock-products data sang seed). Seed initial stock movement per product.
8. **Route hang-hoa.tsx**:
   - `loader: async () => { const [products, categories, units] = await Promise.all([getProducts(), getCategories(), getUnits()]); return { products, categories, units }; }`
   - Component: `useQuery({ queryKey:["products"], queryFn:getProducts, initialData: loaderData.products })`; skeleton khi fetch; `useMutation` create/update → invalidate `["products"]`.
   - Form: name, sku, category (select), unit (select), costPrice, salePrice, imageEmoji, minStock. Validate client + server. Warning costPrice=0/#52.
   - Escape render name/note (#8).
9. **Route ton-kho.tsx**:
   - `loader: getStockLevels`; table: tên SP, SKU, tồn, minStock, status (OK/Low/Out). Highlight đỏ stock<minStock.
   - Adjustment modal: chọn SP, qty, reason (Rã đông/Hư hỏng/Hao hụt/Khác), note. `useMutation recordAdjustment` → invalidate `["stock"]`.
   - History drawer per product: `getProductMovements`.
10. **TanStack Query keys**: `["products"]`, `["stock"]`, `["movements", productId]`, `["categories"]`, `["units"]`. Centralize `src/lib/query-keys.ts`.
11. **Skeleton components** `src/components/ui/skeleton.tsx` (nếu chưa có) cho loading state.

## Todo List

- [x] Migration 2 (Product/Category/Unit/InventoryMovement)
- [x] src/lib/types.ts (DTOs)
- [x] src/server/product-service.ts (validate + adapter)
- [x] src/server/inventory-service.ts (append-only guard)
- [x] src/server/products.ts (CRUD server fns)
- [x] src/server/inventory.ts (stock/movement/adjustment fns)
- [x] src/lib/query-keys.ts
- [x] Extend prisma/seed.ts (catalog + initial stock)
- [x] src/routes/hang-hoa.tsx loader + Query + form CRUD + skeleton
- [x] src/routes/ton-kho.tsx loader + table + adjustment modal — history drawer DEFERRED to Phase 03 (getProductMovements fn exists, not yet wired)
- [x] Skeleton components
- [ ] Test: create product, adjust stock, verify SUM delta = stock — pending formal tester run; scenario gates passed in dual code review

## Success Criteria (Scenario Gates)

- **#4**: Tên SP rỗng/whitespace → 400 + field error VN.
- **#5**: Unicode vi + emoji (🐟🦐) lưu + render đúng.
- **#6**: Qty adjustment > tồn → block + message "chỉ còn X". Qty=0 no-op. Cost warning.
- **#7**: Price âm/0 → block (CHECK constraint + validate). Overflow → Int safe (VND < 2^31).
- **#9**: Search field → Prisma contains parameterized, KHÔNG raw SQL.
- **#15**: 0 products → empty state + CTA "Thêm SP đầu tiên".
- **#17**: Movements lớn → index (productId, createdAt) + aggregate (verify EXPLAIN dùng index).
- **#21**: Adjustment sai số lượng → movement delta có reason, KHÔNG hard-edit.
- **#41**: Soft-delete Product có OrderItem reference → active=false, KHÔNG orphan FK.
- **#52**: costPrice=0 → warning "chưa có vốn", KHÔNG block.
- **#58**: Đổi đơn vị mid-stream → block nếu có movement (or conversion table — YAGNI: block + message).
- Tồn kho = SUM(delta) đúng sau nhiều movement (initial + adjustment + sale Phase 03).
- Loader SSR + Query cache + skeleton mượt (KHÔNG flash trắng).

## Risk Assessment

| Risk                                               | Sev  | Likelihood | Mitigation                                                                                       |
| -------------------------------------------------- | ---- | ---------- | ------------------------------------------------------------------------------------------------ |
| compute-on-read chậm khi movement phình            | Med  | Low (#17)  | index (productId, createdAt); archive cũ Phase 05                                                |
| Race 2 adjustment concurrent → tồn âm              | High | Low (#11)  | InventoryService validate trong tx (Phase 03 sẽ FOR UPDATE; Phase 02 tx đơn giản cho adjustment) |
| CHECK constraint không apply (Prisma @@check beta) | Med  | Med        | validate ở app layer song song; test psql                                                        |
| Adapter mock shape drift                           | Low  | Low        | types.ts shared, test shape == mock                                                              |
| Soft-delete vẫn query được product trong order cũ  | Low  | Low        | OrderItem snapshot name (Phase 03)                                                               |

## Security Considerations

- Mọi server fn `.middleware([withAuth])` (default-deny Phase 01).
- Validate input zod (name trim, price >0) — chống input extremes.
- Escape render name/category/unit/note (XSS #8).
- Soft-delete KHÔNG leak data qua inactive product (filter `active:true` mặc định).
- Search Prisma parameterized (KHÔNG raw SQL #9).
- createdBy = context.user.id (audit who).

## Next Steps

- Phase 02 pass → Phase 03 reference Product (OrderItem.productId, costPriceSnapshot).
- Adapter mock shape → Phase 03+ refactor UI đọc movements trực tiếp (YAGNI giờ).
- `getStockLevels` sẽ được POS Phase 03 gọi real-time sau createOrder (invalidate query).
- Mark `mock-products.ts` deprecated; xóa khi UI đầy DB-backed.
