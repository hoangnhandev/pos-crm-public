---
title: "Ảnh sản phẩm + Chọn SP ở trang đăng bài — Implementation Plan"
status: done
blockedBy: []
blocks: []
buildsOn: [260627-2207-facebook-ad-auto-post] # Phase 06 ads đã done (merged) — plan này mở rộng
---

# Plan — Ảnh sản phẩm + Chọn SP ở trang /dang-bai

**Verdict:** GO (brainstorm 260628). **Source:** `plans/reports/brainstormer-260628-product-image-ad-picker.md`

> **Implemented 2026-06-28** (`/ck:cook` auto mode). 6/6 phases done. tsc 0, build 0 (NODE_ENV=production), lint sạch (file động), `/health` 200, routes 307 (auth, không 500). Migration `20260627184733_add_product_image_url` applied. Code-review: Spec✅ + APPROVED + 0 critical. Flow tương tác đầy đủ = QA thủ công (admin creds).

## Mục tiêu

1. **Part A:** Product thêm ảnh thật (optional) — upload R2, lưu `imageUrl`. Form tạo/sửa + thumbnail (fallback emoji).
2. **Part B:** Trang `/dang-bai` thêm Select sản phẩm → auto-fill ảnh+tên (vẫn sửa được) HOẶC nhập tay như hiện tại.

## Quyết định chốt

| Quyết định      | Chọn                                                                |
| --------------- | ------------------------------------------------------------------- |
| UX chọn SP      | Select điền + vẫn sửa được (Dropzone/input enabled)                 |
| Ảnh cũ R2       | Giữ kẹt (KISS) — KHÔNG imageR2Key                                   |
| Bucket          | Cùng `noelfoods-crm-ads`, prefix `products/`                        |
| Lấy ảnh SP → ad | **Server fn `getProductAdImage(id)`** (server fetch R2, không CORS) |

## Phases

| #   | Phase                                | File chính                                                       | Status |
| --- | ------------------------------------ | ---------------------------------------------------------------- | ------ |
| 01  | DB schema + migration + R2 prefix    | `schema.prisma`, `r2.service.server.ts`                          | done   |
| 02  | Product DTO + schema + service + fns | `types.ts`, `product-service`, `products.functions`              | done   |
| 03  | Form upload ảnh + thumbnail hiển thị | `product-form-dialog.tsx`, `hang-hoa`, `ban-hang`                | done   |
| 04  | Ad picker server fns                 | `products.functions` (`listProductsForAds`, `getProductAdImage`) | done   |
| 05  | Ad generator Select SP + auto-fill   | `dang-bai.tsx`, `ad-generator-form.tsx`                          | done   |
| 06  | Docs + verify (tsc/build/test)       | `docs/*`                                                         | done   |

## Dependencies

- **buildsOn** `260627-2207-facebook-ad-auto-post` (done) — Phase 06 ads đã merge, plan này mở rộng `ad-generator-form`/`marketing`/`r2.service`.
- Chuỗi nội bộ: 01→02→03, 01→04→05, 03+05→06.
- KHÔNG có blocker chưa hoàn thành.

## Key risks

- **Migration prod Dokku** — cột nullable → an toàn. `prisma migrate deploy`.
- **Reuse `use-ad-images`** (ở `src/components/marketing/`) — import chéo catalog→marketing? Giải pháp phase-03.

## Docs impact: **minor** (changelog + system-architecture `+Product.imageUrl`).

## Naming

Plan dir: `plans/260628-product-image-ad-picker/` (date-slug). Cook: `/ck:cook plans/260628-product-image-ad-picker/`.
