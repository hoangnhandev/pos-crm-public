# Phase 02 — POS UI Custom Price

**Priority:** P0 | **Status:** done | **Depends:** phase-01

## Overview

Cập nhật giao diện bán lẻ POS để hiển thị ô nhập số cho phép chỉnh sửa giá bán trực tiếp của mỗi mặt hàng trong giỏ hàng. Hỗ trợ lưu trữ giá đã sửa đổi vào trạng thái nháp giỏ hàng (`DraftState`).

## Files

**Modify:**

- `src/routes/ban-hang.tsx`: Cập nhật cấu trúc `OrderLine` và `DraftState` để lưu `price`, hiển thị ô input để nhập đơn giá, và gửi đơn giá đó qua mutation.

## Implementation Steps

1. **`OrderLine` & `DraftState`**:
   - Định nghĩa trường `price?: number` trong type `OrderLine` và `DraftState`.
2. **Khôi phục nháp**:
   - Cập nhật `useEffect` khôi phục draft để nạp đúng trường `price` của từng dòng hàng.
3. **Cập nhật đơn giá**:
   - Thêm hàm `setPrice(productId: number, price: number)` để chỉnh sửa giá trị ghi đè và ghi nhận vào `lines` state.
4. **Hiển thị cột Đơn giá**:
   - Thay thế văn bản hiển thị đơn giá cố định trong bảng mặt hàng bằng một ô `Input` dạng số:
     - Giá trị mặc định là `l.price !== undefined ? l.price : p.salePrice`.
     - Cho phép chỉnh sửa (kiểu `number`, `min=0`).
     - Định dạng gọn nhẹ trong giỏ hàng.
   - Thêm icon/dấu hiệu trực quan khi giá trị bị ghi đè khác với giá trị niêm yết ban đầu.
5. **Gửi dữ liệu**:
   - Truyền tham số `price` của từng line vào payload của `handleCreateOrder` khi gửi mutation `createMutation.mutate`.

## Success Criteria

- UI biên dịch sạch, không lỗi layout.
- Sửa đơn giá sẽ tự động cập nhật lại tổng tiền hàng và tổng cộng hóa đơn thời gian thực.
- Thao tác reload/refresh trang giữ nguyên các giá bán tùy chỉnh đã sửa trong 4 giờ.
