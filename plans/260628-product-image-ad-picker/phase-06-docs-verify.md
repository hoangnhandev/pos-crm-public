# Phase 06 — Docs + Verify

**Priority:** P1 | **Status:** done | **Depends:** Phase 03 + Phase 05

## Overview

Cập nhật docs (changelog + system-architecture) + verify toàn bộ (tsc, lint, build, /health, pipeline R2→Buffer, migration prod).

## Files

**Modify:**

- `docs/project-changelog.md` — entry feature ảnh SP + chọn SP đăng bài
- `docs/system-architecture.md` — `Product.imageUrl` + R2 prefix `products/` + ad picker fn
- `docs/codebase-summary.md` — nếu có section product/marketing

## Implementation Steps

1. **Docs:**
   - `project-changelog.md`: thêm entry (feat) — ảnh SP optional (R2, prefix products/), chọn SP ở /dang-bai auto-fill.
   - `system-architecture.md`: Phase 02 Product thêm `imageUrl`; Phase 06 marketing thêm `listProductsForAds`/`getProductAdImage`; R2 note prefix `products/`.
2. **Verify compile:**
   - `bun run check` (tsc) → 0 error.
   - `bun run lint` (eslint) → 0 error (warnings OK, không fix over-engineering).
3. **Build:**
   - `NODE_ENV=production bun run build` → 0 error (nhớ prod env, tránh jsxDEV SSR bug Phase 06).
4. **Runtime verify:**
   - `bun run dev` → `/hang-hoa`: tạo SP có ảnh → thumbnail; sửa đổi ảnh; SP không ảnh → emoji.
   - `/dang-bai`: chọn SP có ảnh → Dropzone hiện ảnh + tên điền; chọn "—" → clear; tạo ảnh → preview → đăng Buffer (test kênh FB).
   - `/health` → 200.
5. **Migration prod (nếu deploy):**
   - Dokku: `prisma migrate deploy` (cột nullable an toàn). Verify `imageUrl` column tồn tại.

## Todo

- [ ] changelog entry
- [ ] system-architecture update
- [ ] tsc 0
- [ ] lint 0
- [ ] build 0 (NODE_ENV=production)
- [ ] runtime: hang-hoa upload + thumbnail
- [ ] runtime: dang-bai chọn SP + pipeline đăng bài
- [ ] /health 200

## Success Criteria

- Mọi file sửa compile + build sạch.
- Pipeline end-to-end: tạo SP ảnh → chọn SP ở /dang-bai → tạo ảnh quảng cáo → đăng FB.
- Docs phản ánh đúng implementation.

## Docs impact: **minor** (changelog + system-architecture).

## Done → commit (feat(product): ảnh SP + chọn SP trang đăng bài).
