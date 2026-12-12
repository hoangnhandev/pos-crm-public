# Phase 01 — Implement Category + Unit CRUD

**Priority:** high | **Status:** done

## Overview

Thêm CRUD write ops cho Category & Unit + dialog quản lý trong `/hang-hoa`. Nhân bản pattern Product CRUD (products.functions.ts).

## Key insights

- **No migration**: bảng Category/Unit đã đủ field.
- **2 bộ getters**: giữ `getCategories`/`getUnits` (active-only, cho product dropdown) + thêm `getManageableCategories`/`getManageableUnits` (ALL incl. inactive, cho dialog quản lý).
- **Referential integrity**: Product.categoryId/unitId NOT NULL, no cascade → deactivate phải check `product.count({active:true})`. Throw lỗi VN.
- **Refresh problem**: hang-hoa hiện dùng loaderData cho categories/units (không useQuery) → mutation không refresh dropdown/chip. **Fix**: thêm useQuery categories/units trong hang-hoa để invalidate chạy được.
- **DRY UI**: 1 component `catalog-entity-panel` param `kind: 'category'|'unit'` dùng cho cả 2 tab.

## Architecture / Data flow

```
hang-hoa.tsx
  ├─ useQuery(categories/units)  ← invalidate sau mutation
  ├─ Button "Quản lý danh mục" → <CatalogManageDialog open>
  │     ├─ Tabs: Danh mục | Đơn vị
  │     └─ <CatalogEntityPanel kind="category"> / kind="unit"
  │           ├─ Add form (input + Thêm)
  │           ├─ List rows (name, active badge, edit inline, deactivate/activate)
  │           └─ mutations → catalog.functions → invalidate qk.categories+units+products
```

## Server fn signatures (catalog.functions.ts)

- `getManageableCategories()` GET → `CategoryDTO[]` (all)
- `getManageableUnits()` GET → `UnitDTO[]` (all)
- `createCategory({data:{name}})` POST → `CategoryDTO` (+audit)
- `updateCategory({data:{id,name}})` POST → `CategoryDTO` (+audit)
- `deactivateCategory({data:{id}})` POST → `{ok:true}` (+audit, **chặn nếu product count >0**)
- `activateCategory({data:{id}})` POST → re-activate (optional,低成本 restore)
- Unit: `createUnit`/`updateUnit`/`deactivateUnit`/`activateUnit` tương tự

## Service (catalog-service.server.ts)

```ts
// Trả số product active đang tham chiếu category/unit. >0 → block deactivate.
export async function countActiveProductsByCatalog(kind, id): Promise<number>;
```

## Schemas (types.ts)

```ts
export const categoryNameSchema = z.string().trim().min(1, "Tên không được trống").max(100);
export const categoryInputSchema = z.object({ name: categoryNameSchema });
export const categoryUpdateSchema = z.object({ id: idSchema.shape.id, name: categoryNameSchema });
// unit tương tự (max 32).
```

## Implementation steps

1. `types.ts`: thêm 4 schema + reuse `idSchema`.
2. `catalog-service.server.ts`: `countActiveProductsByCatalog`.
3. `catalog.functions.ts`: 8 fns + 2 manageable getters; deactivate gọi service check → throw Error(`Còn N sản phẩm đang dùng ${name}`).
4. `catalog-entity-panel.tsx`: row list + inline add/edit + deactivate/activate buttons; errMsg parse P2002 → "Tên đã tồn tại".
5. `catalog-manage-dialog.tsx`: Tabs wrapper.
6. `hang-hoa.tsx`: thêm useQuery categories/units (initialData=loaderData), thay loaderData._ bằng data._, thêm nút "Quản lý danh mục" mở dialog.
7. Typecheck + build.

## Todo

- [x] types.ts schemas
- [x] catalog-service.server.ts
- [x] catalog.functions.ts
- [x] catalog-entity-panel.tsx
- [x] catalog-manage-dialog.tsx
- [x] hang-hoa.tsx wire
- [x] tsc + build pass

## Success criteria

- Add/edit/deactivate category & unit OK; re-activate OK.
- Deactivate category có product → toast lỗi "Còn N sản phẩm...".
- Product dropdown + filter chip refresh sau khi add/rename category.
- tsc exit 0, build OK.

## Risk

- File `catalog.functions.ts` có thể >200 dòng (8 fns + 2 getters + audit). **Mitigation**: nếu >200 → tách `category.functions.ts` + `unit.functions.ts`. Ưu tiên giữ 1 file nếu vừa.
- Inline edit UX: giữ đơn giản (toggle input + Save/Cancel), single field `name`.

## Security

- `getCurrentUser()` đầu mỗi fn (default-deny).
- `logAudit()` mọi write action (`create_category`, `update_category`, `deactivate_category`, `activate_category`, unit tương tự).
- Zod validate input (.validator builder chain — client-safe, không leak server module).
