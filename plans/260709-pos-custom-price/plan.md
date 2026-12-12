---
title: "Cho phép sửa giá sản phẩm khi bán lẻ (POS) — Implementation Plan"
status: done
blockedBy: []
blocks: []
buildsOn: []
---

# Plan — Cho phép sửa giá sản phẩm khi bán lẻ (POS)

**Verdict:** GO. **Source:** `plans/reports/brainstormer-260709-pos-custom-price.md`

## Mục tiêu

Cho phép sửa trực tiếp đơn giá bán lẻ của từng dòng sản phẩm tại quầy POS mà không thay đổi giá bán niêm yết trong danh mục.

## Quyết định chốt

| Quyết định             | Chọn                                                                                                 |
| :--------------------- | :--------------------------------------------------------------------------------------------------- |
| **UX chỉnh sửa giá**   | Input nhập số hiển thị trực tiếp tại cột "Đơn giá" của bảng mặt hàng giỏ hàng.                       |
| **Đơn giá lưu trữ**    | Áp dụng giá trị nhập tay làm đơn giá bán (`price`) cho dòng OrderItem tương ứng.                     |
| **Database Schema**    | Không thay đổi (bảng `OrderItem` đã có sẵn cột `price` để chụp snapshot giá bán lẻ thực tế).         |
| **Bảo mật & Cảnh báo** | Kiểm tra trên Server: ghi log Audit/hệ thống nếu đơn giá bán thực tế thấp hơn giá vốn (`costPrice`). |

## Phases

| #   | Phase                       | File chính                     | Status  |
| :-- | :-------------------------- | :----------------------------- | :------ |
| 01  | API Validation + Server POS | `types.ts`, `pos.functions.ts` | done    |
| 02  | POS UI Custom Price         | `ban-hang.tsx`                 | done    |
| 03  | Verification + Docs         | `docs/project-changelog.md`    | done    |

## Dependencies

- Chuỗi nội bộ: 01 → 02 → 03.
- Không có blocker bên ngoài.

## Key risks

- **Nhập nhầm giá cực thấp**: Hạn chế bằng cách thiết lập giá trị nhỏ nhất `min=0` trên UI, và có cảnh báo hiển thị trên giao diện/Audit Log nếu bán dưới giá vốn.
- **Cache nháp giỏ hàng**: Đảm bảo trạng thái khôi phục giỏ hàng (`DraftState`) lưu đúng và tải chính xác đơn giá ghi đè.

## Docs impact

- Cập nhật `docs/project-changelog.md` và `docs/codebase-summary.md` (nếu cần).
