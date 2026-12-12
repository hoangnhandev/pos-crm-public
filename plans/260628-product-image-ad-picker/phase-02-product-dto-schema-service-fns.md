# Phase 02 — Product DTO + Schema + Service + Functions

**Priority:** P0 | **Status:** done | **Depends:** Phase 01

## Overview

Mở rộng ProductDTO/schema/service/CRUD fns để nhận ảnh base64 từ form, server upload R2 (prefix `products/`) rồi lưu `imageUrl`. **Server quyết định URL** (không tin client).

## Key Insights

- `productInputSchema` thêm `imageB64?` + `imageMime?` — KHÔNG thêm `imageUrl` (client không set URL).
- superRefine: có `imageB64` → bắt buộc có `imageMime` (và ngược lại).
- `productUpdateSchema` = `productInputSchema.partial()` → kế thừa field ảnh tự động.
- `createProduct`/`updateProduct`: KHÔNG spread raw `imageB64`/`imageMime` vào Prisma (Prisma không biết) → destructure out, upload nếu có, gán `imageUrl`.
- MIME + cap size reuse `imageMimeSchema` + `IMAGE_MAX_B64_CHARS` từ `marketing.constants`.

## Files

**Modify:**

- `src/lib/types.ts` — `ProductDTO` +`imageUrl: string|null`; `productInputSchema` +`imageB64?`/`imageMime?` + superRefine
- `src/server/product-service.server.ts` — `toProductDTO` +`imageUrl`
- `src/lib/products.functions.ts` — `createProduct`/`updateProduct` upload logic

## Implementation Steps

1. `types.ts` `ProductDTO`: thêm `imageUrl: string | null;` (sau `imageEmoji`).
2. Import `imageMimeSchema` (tạo trong types.ts hoặc reuse — hiện `imageMimeSchema` nằm local trong types.ts Phase 06 block; đưa lên top-level để reuse). Kiểm tra: `imageMimeSchema` đã khai báo trong types.ts (dùng cho generateAdImage). Move lên scope module (nếu còn trong block) → DRY.
3. `productInputSchema`: thêm

   ```ts
   imageB64: z.string().max(IMAGE_MAX_B64_CHARS).optional(),
   imageMime: imageMimeSchema.optional(),
   ```

   - `.superRefine`: nếu `imageB64` mà thiếu `imageMime` (hoặc ngược lại) → addIssue path `["imageB64"]` "Thiếu MIME ảnh".

4. `productUpdateSchema` kế thừa `.partial()` → tự có imageB64/Mime optional. OK, không đổi.
5. `product-service.server.ts` `toProductDTO`: thêm `imageUrl: row.imageUrl,`.
6. `createProduct` handler:

   ```ts
   const { imageB64, imageMime, ...rest } = data;
   const imageUrl = imageB64 && imageMime
     ? (await uploadImage(imageB64, imageMime, "products")).url
     : null;
   const row = await prisma.product.create({ data: { ...rest, imageEmoji: rest.imageEmoji ?? null, imageUrl }, include:{...} });
   ```

   - import `uploadImage` from `@/server/r2.service.server`.

7. `updateProduct` handler: destructure `imageB64`/`imageMime` ra khỏi patch (tránh truyền vào Prisma); nếu có → upload → `patch.imageUrl = url`. Còn lại spread `patch` bình thường.
8. Audit meta create/update: thêm `imageUrl: !!imageUrl` (bool, không log URL đầy đủ — giảm noise).

## Todo

- [ ] `ProductDTO.imageUrl`
- [ ] `productInputSchema` + imageB64/Mime + superRefine
- [ ] `imageMimeSchema` move top-level (DRY)
- [ ] `toProductDTO` + imageUrl
- [ ] `createProduct` upload
- [ ] `updateProduct` upload (giữ imageUrl cũ nếu không có ảnh mới)
- [ ] tsc 0

## Success Criteria

- Create SP có ảnh → R2 key `products/...`, DB `imageUrl` set.
- Create SP không ảnh → `imageUrl` null.
- Update SP không gửi ảnh → `imageUrl` cũ giữ nguyên.
- Update SP gửi ảnh mới → upload + đè `imageUrl`.
- zod reject `imageB64` mà thiếu `imageMime`.

## Security

- MIME validate (chỉ png/jpg/webp). Cap base64 (`IMAGE_MAX_B64_CHARS` ~10MB).
- Server upload + set URL — client không kiểm soát URL.
- `getCurrentUser()` đã guard đầu handler (default-deny).

## Next: Phase 03 (form upload field + thumbnail).
