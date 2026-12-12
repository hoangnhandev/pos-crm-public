# Journal — Plan: Cho phép sửa giá sản phẩm khi bán lẻ (POS)

**Date:** 2026-07-09 | **Phase:** complete | **Plan:** `plans/260709-pos-custom-price/`

## Done

- Brainstorm chốt phương án A (report `brainstormer-260709-pos-custom-price.md`).
- Thiết lập kế hoạch chi tiết với 3 phases.
- Thực hiện hoàn chỉnh Phase 01, 02, 03.
- Kiểm thử toàn bộ hệ thống (`bun test`) và build thử (`bun run build`).
- Cập nhật Changelog hệ thống.

## Decisions

| Topic | Chọn | Lý do |
| :--- | :--- | :--- |
| **UX sửa giá** | Ô Input trực tiếp tại cột "Đơn giá" giỏ hàng | Nhanh chóng, tiện lợi cho POS |
| **Hạch toán** | Ghi đè đơn giá gốc (`OrderItem.price`) | Không cần thay đổi DB Schema |
| **Khôi phục nháp** | Lưu `price` ghi đè vào `DraftState` | Đảm bảo tính liên tục khi refresh |
| **Hậu kiểm** | Ghi nhận price overrides và cờ bán dưới giá vốn vào Audit Log | Tăng tính minh bạch, hạn chế thất thoát |

## Key Insights

- Trường `OrderItem.price` trong database được chụp snapshot tại thời điểm mua, do đó việc thay đổi đơn giá gửi lên từ Client hoàn toàn không phá vỡ tính nhất quán dữ liệu của bảng `Product`.
- Hỗ trợ hiển thị trực quan giá trị bị sửa đổi (bằng chữ màu cam nổi bật) và một nút nhỏ cho phép khôi phục nhanh (`Khôi phục giá gốc`) cải thiện trải nghiệm đáng kể cho nhân viên thu ngân.

## Verification

- **Lint**: Sạch sẽ (`bun run lint` hoàn thành thành công không lỗi).
- **TypeScript**: Biên dịch hoàn hảo (`bunx tsc --noEmit` thành công không có lỗi kiểu).
- **Test Suite**: 60/60 test cases chạy vượt qua 100%.
- **Production Build**: Biên dịch thành công với Vite + Nitro.
