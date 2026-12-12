# Phase 01 — DB Schema + Migration + R2 Prefix

**Priority:** P0 | **Status:** done | **Depends:** none

## Overview

Thêm cột `imageUrl` nullable cho Product + migration. R2 `uploadImage` thêm param `prefix` (DRY cho `ads/` + `products/`).

## Key Insights

- Cột nullable → SP cũ = null → fallback `imageEmoji ?? "📦"`. KHÔNG backfill.
- KHÔNG thêm `imageR2Key` (KISS — đã chốt giữ kẹt ảnh cũ khi đổi).
- R2 prefix DRY: hiện hardcode `ads/${uuid}` → param `prefix="ads"`.

## Files

**Modify:**

- `prisma/schema.prisma` — `Product.imageUrl String?`
- `src/server/r2.service.server.ts` — `uploadImage(b64, mime, prefix="ads")`, key=`${prefix}/${uuid}.${ext}`

**Create:**

- migration qua `bunx prisma migrate dev --name add_product_image_url` (dev) / `migrate deploy` (prod Dokku)

## Implementation Steps

1. `prisma/schema.prisma`: thêm dòng `imageUrl String?` trong model `Product` (sau `imageEmoji`).
2. Tạo migration: `bunx prisma migrate dev --name add_product_image_url` (generate SQL `ALTER TABLE "Product" ADD COLUMN "imageUrl" TEXT;`). Commit migration file.
3. `r2.service.server.ts`: đổi signature `uploadImage(b64, mime, prefix = "ads")`; key=`${prefix}/${crypto.randomUUID()}.${ext}`. Giữ return `{key, url}`.
4. Verify backward-compat: `publishAdPost` gọi `uploadImage(b64, mime)` → default prefix `ads` (KHÔNG đổi). 0 breaking.

## Todo

- [ ] Thêm `Product.imageUrl String?`
- [ ] Generate + commit migration
- [ ] R2 `uploadImage` + param prefix (default `ads`)
- [ ] `bunx prisma generate` (client type)

## Success Criteria

- Migration apply sạch (dev). `prisma generate` pass.
- `uploadImage("...", "image/png")` vẫn prefix `ads/` (default). `uploadImage("...","image/png","products")` → prefix `products/`.
- tsc 0.

## Risk

- Quên `prisma generate` → `toProductDTO` TS error (Product type thiếu imageUrl). Fix: chạy generate.

## Next: Phase 02 (DTO + schema + service + fns dùng imageUrl).
