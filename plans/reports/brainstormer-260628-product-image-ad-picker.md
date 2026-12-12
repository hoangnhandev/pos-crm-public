# Brainstorm — Ảnh sản phẩm + Chọn SP ở trang đăng bài

**Date:** 2026-06-28 | **Verdict:** GO | **Scope:** 1 feature gắn kết (Part B phụ thuộc Part A)

## Problem

1. Tạo SP chưa có ảnh thật — chỉ `imageEmoji` (text). Cần field ảnh (optional).
2. Trang `/dang-bai` đang upload ảnh SP + nhập tên SP bằng tay mỗi lần. Cần option chọn SP có sẵn → auto-fill ảnh + tên (vẫn cho sửa), hoặc nhập tay như hiện tại.

## Hiện trạng (Scout)

- `Product` model: `imageEmoji String?` — **chưa có ảnh thật**.
- `product-form-dialog.tsx`: form có field `emoji`.
- R2: `uploadImage(b64,mime)→{key,url}` (bucket `noelfoods-crm-ads`, key `ads/${uuid}`). Reuse được.
- `/dang-bai`: Dropzone ảnh SP + `productName` text → feed `generateAdImage`/`generateCaption` (cần `productB64`+`productName`).

## Quyết định (đã chốt với user)

| Quyết định | Chọn                                | Lý do                      |
| ---------- | ----------------------------------- | -------------------------- |
| UX chọn SP | **Select điền + vẫn sửa được**      | Linh hoạt, ít phá form     |
| Ảnh cũ R2  | **Giữ kẹt (KISS)**                  | 1 admin, rác nhỏ, +0 field |
| Bucket     | **Cùng bucket, prefix `products/`** | KISS, không +infra         |

## Solution (Final)

### Part A — Ảnh sản phẩm (optional)

- **DB:** `Product.imageUrl String?` (nullable, không backfill — SP cũ=null→fallback emoji). **KHÔNG** thêm `imageR2Key` (KISS).
- **Migration:** add column nullable.
- **R2 service:** `uploadImage(b64,mime,prefix="ads")` — param prefix DRY (`ads/` + `products/`).
- **Schema (`types.ts`):** `productInputSchema` + `imageB64?` + `imageMime?` (cap `IMAGE_MAX_B64_CHARS`, MIME). superRefine: có b64→phải có mime.
- **ProductDTO:** + `imageUrl: string|null`. Adapter `toProductDTO` + field.
- **Service:** `createProduct`: có b64→upload(prefix `products`)→`imageUrl`. `updateProduct`: có b64→upload mới; không→giữ. **Server set URL** (không tin client).
- **Form:** `product-form-dialog.tsx` + field upload (reuse `validateImageFile`+`readImage`) + thumbnail preview.
- **Hiển thị (optional):** `/hang-hoa` + `/ban-hang`: thumbnail nếu `imageUrl`, fallback `imageEmoji ?? "📦"`.

### Part B — Chọn SP ở `/dang-bai`

- **Server fn:** `listProductsForAds()` (admin) → `[{id,name,imageUrl}]` (active only). Reuse `getProducts`.
- **Loader:** `/dang-bai` merge products (+`listBufferChannels`).
- **Form:** `ad-generator-form.tsx` + `<Select>` SP ở đầu form. `onChange`→fetch `imageUrl`→blob→`readImage`→`setProduct`+`setProductName`. **Dropzone + input vẫn enabled** (sửa/override OK). State `selectedProductId`; chọn "—" = nhập tay.
- **CORS:** spike client fetch R2 public URL. Nếu chặn → fallback server fn `getProductAdImage(id)`.

## Multi-Persona Verdict: GO

- Architect GO: cột nullable + fn list + Select, DRY catalog pattern.
- Security GO: upload qua `requireAdmin` (đã có), cap size + MIME, server set URL.
- Perf GO: list trim nhỏ, b64 chỉ fetch khi chọn.
- UX GO: select + auto-fill + editable + preview.
- Devil GO: giữ `imageEmoji` fallback (YAGNI — không bỏ).

## Files (≈12 modify, 0 create — reuse Dropzone/readImage)

- prisma/schema.prisma, migration
- src/server/r2.service.server.ts (prefix param)
- src/lib/types.ts, src/server/product-service.server.ts
- src/lib/products.functions.ts (create/update upload + listProductsForAds)
- src/components/products/product-form-dialog.tsx (upload + preview)
- src/routes/hang-hoa.tsx, src/routes/ban-hang.tsx (optional thumbnail)
- src/routes/dang-bai.tsx (loader merge)
- src/components/marketing/ad-generator-form.tsx (Select SP + auto-fill)

## Risks

| Risk                 | Severity   | Mitigation                                    |
| -------------------- | ---------- | --------------------------------------------- |
| CORS R2 public URL   | Low        | Spike; fallback server fn `getProductAdImage` |
| Migration prod Dokku | Low        | `prisma migrate deploy`, cột nullable an toàn |
| Orphan ảnh R2 đổi SP | Negligible | Accepted (KISS)                               |

## Success Criteria

- Tạo/sửa SP upload ảnh → lưu R2, hiển thị thumbnail.
- SP chưa ảnh → fallback emoji.
- `/dang-bai`: chọn SP → ảnh+tên auto-fill, vẫn sửa được; nhập tay vẫn hoạt động.

## Next Steps

→ `/ck:plan` tạo implementation plan (phase files + TODO). Docs impact: **minor** (changelog + system-architecture thêm `Product.imageUrl`).
