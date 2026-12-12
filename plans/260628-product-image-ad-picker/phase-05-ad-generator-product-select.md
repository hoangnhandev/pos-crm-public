# Phase 05 — Ad Generator: Select SP + Auto-fill

**Priority:** P0 | **Status:** done | **Depends:** Phase 04

## Overview

`/dang-bai` loader merge products list. `ad-generator-form.tsx` thêm `<Select>` SP ở đầu form → chọn → call `getProductAdImage` → `setProduct` + `setProductName`. Dropzone + input vẫn enabled (sửa/override OK). Chọn "—" = nhập tay.

## Key Insights

- UX chốt: "Select điền + vẫn sửa được". KHÔNG lock Dropzone/input.
- State `selectedProductId`. Khi chọn SP: async load ảnh (loading state nhẹ). Khi đang load → disable tạm "Tạo ảnh" nếu cần (hoặc cho gen với ảnh cũ — KISS: không chặn, chỉ toast nếu chọn mà chưa load xong).
- Chọn SP khác → replace ảnh+tên. Chọn "—" (value "") → clear product+tên (nhập tay).
- Override: sau khi chọn, user vẫn upload ảnh khác / sửa tên → `selectedProductId` vẫn giữ (chỉ là gợi ý ban đầu, không ràng buộc).
- Reuse existing `Img` shape (`{b64, mime}`) → `setProduct({b64, mime})`.

## Files

**Modify:**

- `src/routes/dang-bai.tsx` — loader merge `listProductsForAds()` (try/catch → `{channels, products, error}`)
- `src/components/marketing/ad-generator-form.tsx` — props `products`, `<Select>` SP, handler auto-fill

## Implementation Steps

1. `dang-bai.tsx` loader: thêm `const products = await listProductsForAds().catch(() => [])` → return `{ channels, products, error }`. Import `listProductsForAds`.
2. Truyền `products={data.products}` vào `<AdGeneratorForm>`.
3. `ad-generator-form.tsx`:
   - Props: `{ channels: ChannelDTO[]; products: ProductAdOption[] }`.
   - State thêm: `selectedProductId: string` ("" = nhập tay), `loadingProduct: boolean`.
   - Import `getProductAdImage` từ `@/lib/products.functions` + `ProductAdOption` type.
   - Render `<Select>` SP ở **đầu** khối LEFT (trên Dropzone). Option đầu value "" = "— Nhập thủ công —". Map products (hiển thị tên + marker nếu chưa ảnh, VD: tên + " (chưa ảnh)" khi imageUrl null).
   - Handler `onPickProduct(id)`:
     ```ts
     if (!id) {
       setSelectedProductId("");
       setProduct(null);
       setProductName("");
       return;
     }
     setSelectedProductId(id);
     setLoadingProduct(true);
     try {
       const r = await getProductAdImage({ data: { id: Number(id) } });
       setProduct({ b64: r.b64, mime: r.mime });
       setProductName(r.name);
     } catch (e) {
       toast.error(e instanceof Error ? e.message : "Không tải được ảnh SP — nhập tay.");
     } finally {
       setLoadingProduct(false);
     }
     ```
   - Dropzone ảnh SP + productName input: **KHÔNG đổi** (vẫn enabled, vẫn setProduct/setProductName — override tự nhiên).
4. UX polish: khi `loadingProduct` → spinner nhỏ trên Select. Badge "Đã chọn: {name}" tuỳ chọn.

## Todo

- [ ] `dang-bai.tsx` loader merge products
- [ ] `AdGeneratorForm` props products
- [ ] `<Select>` SP đầu form + option "Nhập thủ công"
- [ ] `onPickProduct` handler (getProductAdImage → setProduct + setProductName)
- [ ] loading state
- [ ] tsc 0

## Success Criteria

- Chọn SP có ảnh → Dropzone hiện ảnh SP + productName điền tên (vẫn sửa được).
- Chọn SP không ảnh → toast "chưa có ảnh" + giữ nhập tay.
- Chọn "Nhập thủ công" → clear ảnh+tên.
- Sau chọn, upload ảnh khác / sửa tên → vẫn hoạt động (override).
- Tạo ảnh + đăng bài pipeline không đổi (preview → R2 → Buffer).

## Risk

- Load ảnh SP chậm (fetch R2) → loading state rõ. SP lớn base64 nặng → nhưng `IMAGE_MAX_BYTES` đã cap ở upload.

## Next: Phase 06 (docs + verify).
