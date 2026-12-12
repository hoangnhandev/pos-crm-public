# Plan — CRUD Danh mục (Category) + Đơn vị (Unit) cho Hàng hóa

**Date:** 2026-06-27 | **Slug:** category-unit-crud | **Mode:** cook/interactive

## Mục tiêu

Thêm chức năng CRUD (create/update/deactivate) cho Category & Unit. Truy cập qua dialog "Quản lý danh mục" mở từ trang `/hang-hoa`.

## Context

- Bảng `Category` & `Unit` đã tồn tại đầy đủ (`id`, `name` unique, `active`, `createdAt`) → **KHÔNG cần migration**.
- Chỉ có `getCategories`/`getUnits` (GET, active-only) trong `products.functions.ts`. Thiếu write ops.
- `CategoryDTO`/`UnitDTO` & `qk.categories`/`qk.units` đã có.
- Pattern chuẩn: `createServerFn` + `.validator(zod)` + `getCurrentUser()` default-deny + `logAudit()` + soft-delete (`active=false`).

## Quyết định (đã chốt)

| Quyết định            | Chốt                                                                            |
| --------------------- | ------------------------------------------------------------------------------- |
| UI placement          | Dialog trong `/hang-hoa` (nút "Quản lý danh mục"), Tabs Category/Unit           |
| Phạm vi               | Category + Unit (DRY, 1 component dùng chung)                                   |
| Referential integrity | Deactivate bị **chặn** nếu còn Product active tham chiếu → throw lỗi VN rõ ràng |
| Auth                  | `getCurrentUser()` (nhất quán với product CRUD, CRM 1 admin)                    |
| Xóa                   | Soft-delete (`active=false`) + cho re-activate                                  |

## Phases

- [phase-01-implement-crud.md](./phase-01-implement-crud.md) — schemas + service + server fns + UI dialog + wire vào hang-hoa **(DONE)**

## File map

**Tạo mới:**

- `src/server/catalog-service.server.ts` — `countProductsByCatalog(kind, id)` referential check
- `src/lib/catalog.functions.ts` — 8 server fns (CRUD category + unit, admin getters trả ALL)
- `src/components/catalog/catalog-manage-dialog.tsx` — shell Dialog + Tabs
- `src/components/catalog/catalog-entity-panel.tsx` — list + inline add/edit + deactivate (dùng cho cả 2)

**Sửa:**

- `src/lib/types.ts` — `categoryInputSchema/Update`, `unitInputSchema/Update`
- `src/routes/hang-hoa.tsx` — thêm useQuery cho categories/units + nút mở dialog

**Không sửa:** prisma (no migration), seed.

## Success criteria

- `bunx tsc --noEmit` exit 0
- `bun run build` OK
- Thêm/sửa/ẩn category & unit hoạt động; ẩn category có product → toast chặn; dropdown & chip tự refresh sau mutation.

## Docs impact

minor — cập nhật `docs/codebase-summary.md` (+ Phase 02 file inventory).
