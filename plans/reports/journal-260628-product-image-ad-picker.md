# Journal — Plan: Ảnh SP + Chọn SP trang đăng bài

**Date:** 2026-06-28 | **Phase:** planning | **Plan:** `plans/260628-product-image-ad-picker/`

## Done

- Brainstorm chốt GO (report `brainstormer-260628-product-image-ad-picker.md`).
- Research CORS R2: r2.dev mặc định KHÔNG CORS rule → browser `fetch` bytes bị block; `<img src>` OK. → quyết dùng server fn `getProductAdImage` (server fetch nội bộ).
- Viết plan.md + 6 phase files.
- Hydrate tasks #6-11 + dependency chain (P02/P04 serialize types.ts).

## Decisions

| Topic        | Chọn                                     | Lý do                 |
| ------------ | ---------------------------------------- | --------------------- |
| Ảnh SP lưu   | R2 `products/` prefix (cùng bucket)      | KISS, reuse infra     |
| Ảnh cũ đổi   | Giữ kẹt (KHÔNG imageR2Key)               | KISS, 1 admin rác nhỏ |
| UX chọn SP   | Select điền + vẫn sửa                    | linh hoạt             |
| Lấy ảnh → ad | Server fn getProductAdImage              | tránh CORS            |
| image-utils  | Move validateImageFile/readImage→src/lib | DRY catalog+marketing |

## Key insight

`Product.imageUrl String?` nullable, KHÔNG backfill (cũ=null→fallback emoji). Server set URL (không tin client). superRefine imageB64↔imageMime.

## Next

`/ck:cook plans/260628-product-image-ad-picker/` → implement. buildsOn 260627-2207 (done). Docs impact: minor.

## Unresolved

- Phase 03: field ảnh CHỈ thêm/đổi (KHÔNG xoá ảnh đã lưu) — YAGNI, follow-up nếu cần nút xoá.
- Migration prod Dokku: `prisma migrate deploy` khi deploy.

## Implemented (2026-06-28 — `/ck:cook` auto)

6/6 phases done. Pre-flight scan PASS 100% (codebase khớp giả định plan).

- P01: `Product.imageUrl String?` + migration `202606271733_add_product_image_url` applied (Prisma 7, `prisma.config.ts` không auto-load `.env` → source env). `uploadImage` +param prefix `"ads"|"products"` (default ads, backward-compat).
- P02: `productShape` + `refineProductImage` (DRY — superRefine imageB64↔imageMime trên cả input+update, tránh `.partial()` trên ZodEffects). create/update destructure imageB64/Mime ra, server upload→imageUrl (không tin client). Audit meta `{imageUrl:!!imageUrl}`.
- P03: `image-utils.ts` (move helpers, DRY catalog↔marketing) + `product-thumb.tsx` shared + form upload field+thumbnail.
- P04: `listProductsForAds` + `getProductAdImage` (requireAdmin, server fetch R2→base64 tránh CORS).
- P05: dang-bai loader merge products + Select SP (sentinel "manual" — Radix cấm empty string) + onPickProduct auto-fill.
- P06: docs (changelog + system-architecture) + verify.

Verify: tsc 0, build 0 (NODE_ENV=production, `vite build` 2.05s), lint sạch mọi file động (login.tsx:185-186 pre-existing prettier, ngoài scope), dev boot port 8081, `/health` 200, `/hang-hoa`+`/dang-bai` 307 (auth redirect, KHÔNG 500 → loader chạy sạch).

Code-review (dual-verdict, sonnet): Spec✅ PASS + Quality APPROVED + **0 critical**. 1 fix áp dụng: stale-preview khi đổi SP (reset `preview`+`status` trong onPickProduct — tránh đăng nhầm SP cũ). 5 minor còn lại = intentional divergence / defense-in-depth (skip).
Simplifier (haiku): code đã clean, 1 format nhỏ hang-hoa, tsc 0.

## Notes

- Flow tương tác đầy đủ (login admin → upload ảnh R2 → chọn SP → Gemini gen → Buffer FB) = QA thủ công (cần creds + R2/Gemini/Buffer env). Automated verify đã cover boot/compile/auth-redirect.
- Prod deploy: `prisma migrate deploy` (cột nullable an toàn).
