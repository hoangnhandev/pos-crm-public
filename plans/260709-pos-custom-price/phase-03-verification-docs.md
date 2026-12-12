# Phase 03 — Verification + Docs

**Priority:** P1 | **Status:** done | **Depends:** phase-02

## Overview

Thực hiện chạy toàn bộ test suite để đảm bảo không phát sinh lỗi hồi quy, biên dịch bản build chính thức và cập nhật Changelog hệ thống.

## Files

**Modify:**

- `docs/project-changelog.md`: Ghi nhận thay đổi tính năng chỉnh sửa đơn giá bán lẻ tại POS.

## Implementation Steps

1. **Kiểm tra biên dịch & lint**:
   - Chạy `bun run lint` để định dạng code sạch.
   - Chạy `bunx tsc --noEmit` kiểm tra kiểu.
2. **Kiểm tra tính đúng đắn**:
   - Chạy `bun test` đảm bảo 60 tests hiện có hoạt động ổn định.
3. **Cập nhật tài liệu**:
   - Bổ sung mục thay đổi vào `docs/project-changelog.md`.

## Success Criteria

- Lệnh build `bun run build` thành công mà không có lỗi.
- Đầy đủ test suite chạy pass 100%.
