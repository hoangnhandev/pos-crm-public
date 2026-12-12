# Phase 04 — Ad Picker Server Functions

**Priority:** P0 | **Status:** done | **Depends:** Phase 01 (imageUrl field)

## Overview

2 server fns cho trang `/dang-bai`: `listProductsForAds()` (dropdown) + `getProductAdImage(id)` (server fetch R2 → base64, tránh CORS).

## Key Insights

- **CORS R2:** browser `fetch(imageUrl)` đọc bytes bị CORS block (r2.dev mặc định không CORS rule). `<img src>` thì OK. → Dùng **server fn `getProductAdImage`** fetch nội bộ (server→R2, không CORS) → return base64. Reliable, 0 config phụ thuộc.
- `listProductsForAds` trim fields: `[{id, name, imageUrl}]` (KHÔNG gửi base64 cho tất cả — nặng). Active only.
- Cả 2 fn `requireAdmin()` (trang đăng bài admin-only, theo pattern `marketing.functions`).
- `getProductAdImage`: SP không có ảnh → throw error rõ "SP chưa có ảnh" để UI toast + fallback nhập tay.

## Files

**Modify:**

- `src/lib/products.functions.ts` — thêm `listProductsForAds` + `getProductAdImage`
- `src/lib/types.ts` — thêm `ProductAdOption` type (`{id,name,imageUrl}`)

## Implementation Steps

1. `types.ts`: thêm
   ```ts
   export type ProductAdOption = { id: number; name: string; imageUrl: string | null };
   ```
2. `products.functions.ts` — `listProductsForAds`:

   ```ts
   export const listProductsForAds = createServerFn({ method: "GET" }).handler(async () => {
     await requireAdmin();
     const rows = await prisma.product.findMany({
       where: { active: true },
       select: { id: true, name: true, imageUrl: true },
       orderBy: { name: "asc" },
     });
     return rows as ProductAdOption[];
   });
   ```

   - import `requireAdmin` từ `auth-service.server` (hoặc check getCurrentUser? Trang đăng bài = admin → dùng `requireAdmin` cho nhất quán marketing).

3. `getProductAdImage`:

   ```ts
   export const getProductAdImage = createServerFn({ method: "GET" })
     .validator((raw: unknown) => idSchema.parse(raw))
     .handler(async ({ data }) => {
       await requireAdmin();
       const p = await prisma.product.findUnique({
         where: { id: data.id },
         select: { name: true, imageUrl: true },
       });
       if (!p?.imageUrl) throw new Error("Sản phẩm chưa có ảnh — upload ảnh ở trang Hàng hóa.");
       const res = await fetch(p.imageUrl);
       if (!res.ok) throw new Error(`Không tải được ảnh SP (${res.status}).`);
       const buf = Buffer.from(await res.arrayBuffer());
       const mime = p.imageUrl.endsWith(".png")
         ? "image/png"
         : p.imageUrl.endsWith(".jpg") || p.imageUrl.endsWith(".jpeg")
           ? "image/jpeg"
           : "image/webp";
       return { name: p.name, b64: buf.toString("base64"), mime };
     });
   ```

   - return type `ProductAdImage` (`{name, b64, mime}`) — thêm vào types.ts.

## Todo

- [ ] `ProductAdOption` + `ProductAdImage` types
- [ ] `listProductsForAds` (requireAdmin, trim)
- [ ] `getProductAdImage` (requireAdmin, server fetch R2)
- [ ] tsc 0

## Success Criteria

- `listProductsForAds` trả active SP `[{id,name,imageUrl}]` (có/không ảnh).
- `getProductAdImage(id)` SP có ảnh → `{name, b64, mime}` (base64 hợp lệ).
- `getProductAdImage(id)` SP không ảnh → throw "chưa có ảnh".
- STAFF gọi → 403 (requireAdmin).

## Security

- `requireAdmin()` guard (default-deny). SP chỉ active mới list.
- Server fetch internal → KHÔNG leak URL về client (chỉ base64).

## Next: Phase 05 (form Select SP + auto-fill).
