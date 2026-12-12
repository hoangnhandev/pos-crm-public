# Phase 01 — API Validation + Server POS

**Priority:** P0 | **Status:** done | **Depends:** none

## Overview

Cập nhật Zod schema `createOrderSchema` trên client và server để chấp nhận trường `price` (optional, kiểu số nguyên không âm) cho mỗi mặt hàng. Cập nhật server function `createOrder` để sử dụng đơn giá ghi đè này khi tính toán tổng số tiền và tạo OrderItem.

## Files

**Modify:**

- `src/lib/types.ts`: Cập nhật `createOrderSchema` Zod validation.
- `src/lib/pos.functions.ts`: Cập nhật hàm `createOrder` để đọc, validate và ghi nhận đơn giá bán tùy chỉnh.

## Implementation Steps

1. **[types.ts](file:///home/hoangnhandev/my-project/personal/withly-crm/src/lib/types.ts)**:
   - Thêm `price: z.number().int().nonnegative().optional()` vào Zod Schema `createOrderSchema.items`.
2. **[pos.functions.ts](file:///home/hoangnhandev/my-project/personal/withly-crm/src/lib/pos.functions.ts)**:
   - Cập nhật mapping `snapshots` để xác định `price` cho từng dòng mặt hàng:
     ```typescript
     const finalPrice = item.price !== undefined ? item.price : p.salePrice;
     ```
   - Cảnh báo/ghi nhận nếu `finalPrice < p.costPrice` (nếu giá bán dưới giá vốn).
   - Thay thế giá bán bằng `finalPrice` trong logic `totals` và tạo `OrderItem` qua Prisma.

## Success Criteria

- Lệnh `bunx tsc --noEmit` hoàn thành sạch sẽ không có lỗi type.
- Unit tests cũ vẫn pass không ảnh hưởng.
