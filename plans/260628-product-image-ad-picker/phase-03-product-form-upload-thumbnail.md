# Phase 03 — Form Upload Ảnh + Thumbnail Hiển Thị

**Priority:** P1 | **Status:** done | **Depends:** Phase 02

## Overview

`product-form-dialog.tsx` thêm field upload ảnh (optional) + thumbnail preview. Bảng `/hang-hoa` + POS `/ban-hang` hiển thị thumbnail nếu có `imageUrl`, fallback emoji.

## Key Insights

- **Reuse issue:** `validateImageFile` + `readImage` đang ở `src/components/marketing/use-ad-images.ts`. Catalog import marketing → lạ. **Giải pháp DRY:** move 2 helper sang `src/lib/image-utils.ts` (client-safe, shared). Marketing + catalog cùng import. Hoặc tạo `src/components/common/use-image-pick.ts`. Chọn `src/lib/image-utils.ts` (thuần fn, không hook).
- Form state thêm `imageB64`/`imageMime`/`imagePreviewUrl` (data-URL cho thumbnail khi chọn file mới; edit mode dùng `initial.imageUrl` làm preview).
- Thumbnail hiển thị: `<img src={imageUrl}>` → **không bị CORS** (img display). OK.

## Files

**Modify:**

- `src/components/products/product-form-dialog.tsx` — FormState + ảnh, ProductFormValues + ảnh, field upload + preview, submit gửi imageB64/Mime
- `src/routes/hang-hoa.tsx` — cột/badge thumbnail (line ~370 `{r.imageEmoji ?? "📦"}`)
- `src/routes/ban-hang.tsx` — thumbnail (line ~331, ~629)
- `src/components/marketing/use-ad-images.ts` — re-export từ `image-utils` (hoặc redirect import). Giữ API ổn định.

**Create:**

- `src/lib/image-utils.ts` — `validateImageFile`, `readImage`, type `Img` (move từ use-ad-images)

## Implementation Steps

1. Tạo `src/lib/image-utils.ts`: move `validateImageFile` + `readImage` + `Img` type từ `use-ad-images.ts`. Pure fn, client-safe, import `IMAGE_*` từ `marketing.constants`.
2. `use-ad-images.ts`: re-export từ `image-utils` (`export { validateImageFile, readImage, type Img } from "@/lib/image-utils"`) — giữ `useDefaultTemplate` hook tại chỗ. 0 breaking cho ad-generator-form.
3. `product-form-dialog.tsx`:
   - FormState thêm: `imageB64: string; imageMime: string; imagePreview: string;` (imagePreview = data-URL mới HOẶC initial.imageUrl).
   - EMPTY: imageB64/Mime "", imagePreview "".
   - `toForm`: nếu `initial?.imageUrl` → `imagePreview = initial.imageUrl`.
   - ProductFormValues thêm `imageB64?: string; imageMime?: string`.
   - Field mới "Ảnh sản phẩm" (optional): hidden `<input type=file accept=IMAGE_ACCEPT_ATTR>` + thumbnail `<img>` (nếu imagePreview) + nút chọn + nút xoá (clear imageB64/Mime/preview; edit mode clear = xoá về null? Quyết định: clear chỉ clear lựa chọn local, gửi imageB64="" → server giữ cũ? Cần "xoá ảnh" thực sự → Phase này: nút "Xoá ảnh" set `imageB64=null-sentinel`? **KISS:** field optional, KHÔNG hỗ trợ xoá ảnh đã có trong scope này (chỉ thêm/đổi). Note sebagai follow-up).
     → Quyết định chốt: chỉ THÊM/ĐỔI ảnh. Không nút xoá ảnh đã lưu (YAGNI — thêm sau nếu cần).
   - `validateImageFile(file)` → error toast hoặc set. `readImage(file)` → `{b64, mime}` → setForm + setPreview data-URL.
   - submit: gửi `imageB64: form.imageB64 || undefined, imageMime: form.imageMime || undefined`.
4. `hang-hao.tsx` (~line 370): thay `{r.imageEmoji ?? "📦"}` → `<ProductThumb product={r} />` (component nhỏ: `<img src={imageUrl} class=h-8 w-8 object-cover rounded> || <span>{imageEmoji ?? "📦"}</span>`). Tạo `src/components/products/product-thumb.tsx` (DRY — dùng cả hang-hoa + ban-hang).
5. `ban-hang.tsx` (~line 331, ~629): dùng `ProductThumb`.

## Todo

- [ ] `src/lib/image-utils.ts` (move helpers)
- [ ] `use-ad-images.ts` re-export
- [ ] `product-form-dialog` FormState + field upload + thumbnail preview
- [ ] submit gửi imageB64/Mime
- [ ] `product-thumb.tsx` (shared component)
- [ ] `hang-hoa.tsx` + `ban-hang.tsx` dùng ProductThumb
- [ ] tsc 0

## Success Criteria

- Tạo SP: chọn ảnh → thumbnail preview → lưu → imageUrl set.
- Sửa SP có ảnh: thumbnail hiện ảnh R2; đổi ảnh → preview mới → lưu đè.
- Bảng hang-hoa + POS: SP có ảnh → thumbnail; không ảnh → emoji fallback.
- ad-generator-form vẫn chạy (use-ad-images API ổn định qua re-export).

## Risk

- Re-export `use-ad-images` → đảm bảo ad-generator-form import path không gãy. Test `/dang-bai` load.

## Next: Phase 04 (ad picker server fns).
