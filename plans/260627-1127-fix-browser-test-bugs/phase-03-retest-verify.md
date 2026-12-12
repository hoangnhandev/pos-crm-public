# Phase 03 — Compile + Re-test browser 2 bug

**Priority:** HIGH | **Status:** completed | **Risk:** THẤP | **Phụ thuộc:** Phase 01 + 02 | **Completed:** 2026-06-27

## Overview

Sau khi fix cả 2 bug, compile + re-test trên browser (`192.168.65.2:8080`) verify full-stack (UI + DB) trước khi bàn giao.

## Key insights

- Browser chạy trong container → URL `http://192.168.65.2:8080` (hostname bị Vite allowedHosts chặn).
- DB query qua `docker exec noelfoods-db psql -U nf -d noelfoods -c "..."`.
- Login: `admin` / `admin123`.

## Requirements

- 0 lỗi compile/type.
- BUG-1 + BUG-2 verified hết thất bại → pass.

## Implementation steps

1. **Compile**: `bun run build` (hoặc `npx tsc --noEmit`). Fix lỗi type nếu có.
2. **Vite HMR pickup**: dev server đang chạy (port 8080) → reload page. Nếu migration chạy rồi thì Prisma client cần regenerate (postinstall tự generate; nếu dev server lỗi → restart `bun run dev`).
3. **Re-test BUG-1** (`/khach-hang`):
   - Tạo KH mới, chọn Tag=VIP, SĐT mới (vd 0911000001), submit.
   - Verify: toast OK, list hiển thị "VIP" badge, summary "Khách VIP"=1.
   - DB: `docker exec noelfoods-db psql -U nf -d noelfoods -c "SELECT name, tag FROM \"Customer\" ORDER BY id DESC LIMIT 1;"` → `tag=VIP`.
   - Edit KH đó → đổi sang "Khách lẻ" → verify DB `tag=LE` + filter "Khách lẻ" hiện KH.
4. **Re-test BUG-2** (`/dong-tien`):
   - Tạo giao dịch Chi (vd "Điện" 30.000) → verify P&L "Chi phí" tăng ngay (50.000→80.000), "Lợi nhuận ròng" giảm — **không F5**.
   - Sửa amount giao dịch → P&L update.
   - Xóa giao dịch → P&L "Chi phí" giảm ngay.
5. **Regression glance**: Dashboard KPI vẫn đúng; Đơn hàng/Hóa đơn list không vỡ.

## Todo

- [x] bun run build pass
- [x] Re-test BUG-1 (create VIP + edit + DB verify)
- [x] Re-test BUG-2 (create + edit + delete giao dịch, P&L live)
- [x] Regression glance Dashboard/Đơn hàng/Hóa đơn
- [x] Cập nhật browser-test report (PASS/FAIL)

## Success criteria

- Compile sạch.
- BUG-1: tag persist DB + UI (create + edit).
- BUG-2: P&L live-update sau CRUD giao dịch (không F5).
- Không regression ở trang khác.

## Risk assessment

- **Prisma client stale** sau migration: nếu type lỗi → `bun run db:generate` + restart dev server.
- **HMR cache**: đôi khi cần hard reload (Ctrl+Shift+R) hoặc restart dev server.

## Verification artifacts

- Screenshot: `.claude/browser-test/reports/2026-06-27/noelfoods-crm-full-app/screenshots/` (thêm ảnh re-test).
- Update report.md: mark BUG-1/BUG-2 FIXED + evidence.

## Next steps

- Báo cáo kết quả cho user.
- Hỏi user: có commit (git-manager) + cleanup test data không.

**Completion note (2026-06-27):** Done. bun run build PASS (exit 0). Re-tested both bugs browser full-stack → PASS (evidence in report.md "Re-test sau fix"). No regression. Code review dual-verdict PASS (Spec PASS + Quality APPROVED, 0 Critical).
