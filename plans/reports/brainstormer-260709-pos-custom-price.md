# Brainstorm: Cho phép sửa giá sản phẩm khi bán lẻ (POS)

## 1. Problem Statement & Requirements

- **Yêu cầu**: Người dùng muốn có khả năng chỉnh sửa đơn giá bán trực tiếp của từng mặt hàng khi thực hiện bán lẻ (POS) tại quầy, thay vì bắt buộc dùng giá niêm yết trong danh mục.
- **Mục tiêu**: Giúp linh hoạt đàm phán, làm tròn giá hoặc giảm giá trực tiếp cho khách lẻ tại quầy mà không cần đổi giá gốc trong danh mục sản phẩm.

---

## 2. Đề xuất các Phương án Giải quyết

### Phương án A (Khuyên dùng): Cho phép đè giá trực tiếp (Custom Price Override) từng dòng

- **Mô tả**:
  - Bổ sung trường `price` (optional) vào schema input của mỗi mặt hàng trong API tạo đơn.
  - Trên UI giỏ hàng, cho phép hiển thị ô nhập số cho cột đơn giá (mặc định hiển thị `salePrice`, cho phép click sửa đổi).
- **Ưu điểm**:
  - Trực quan, cực kỳ linh hoạt (đúng thói quen kinh doanh thực phẩm lẻ tại VN).
  - Không thay đổi Database Schema hiện tại vì bảng `OrderItem` đã có sẵn trường `price` để lưu snapshot giá bán tại thời điểm tạo đơn.
- **Nhược điểm**: Cần kiểm soát nghiệp vụ để tránh nhân viên vô tình bán quá thấp (dưới giá vốn).

### Phương án B: Giảm giá theo từng dòng hàng (Line Item Discount)

- **Mô tả**: Giữ nguyên đơn giá niêm yết, bổ sung trường giảm giá tuyệt đối (VND) hoặc phần trăm (%) vào mỗi dòng hàng.
- **Ưu điểm**: Hạch toán kế toán rõ ràng (giữ nguyên doanh thu gộp ban đầu và tách biệt phần chiết khấu).
- **Nhược điểm**: Người bán phải tính toán ngược (ví dụ: muốn bán 110k thay vì 120k thì phải nhập giảm giá 10k), gây chậm trễ thao tác khi đông khách lẻ.

### Phương án C: Bổ sung trường "Giá bán lẻ" riêng biệt vào danh mục sản phẩm

- **Mô tả**: Thêm cột `retailPrice` bên cạnh `salePrice` vào bảng `Product` trong Database Schema.
- **Ưu điểm**: Tự động áp dụng giá bán lẻ khi chọn khách hàng là "Khách lẻ".
- **Nhược điểm**: Kém linh hoạt (không đàm phán/làm tròn được) và yêu cầu migration DB.

---

## 3. Multi-Persona Debate & Verdict

### Verdict: GO (Phương án A)

### Persona Perspectives

- **Architect**: **GO**. Phương án A hoàn toàn phù hợp với cấu trúc hiện tại. Bảng `OrderItem` trong Prisma vốn dĩ đã lưu snapshot cột `price` độc lập với bảng `Product`. Việc nâng cấp chỉ yêu cầu thêm thuộc tính optional vào DTO/Schema mà không cần migration dữ liệu.
- **Security**: **CAUTION**. Cần có cơ chế cảnh báo hoặc chặn nếu giá bán custom thấp hơn giá vốn (`costPrice`) để tránh gây lỗ hoặc gian lận từ nhân viên. Nên ghi nhận vào `AuditLog` nếu có sự thay đổi giá lớn.
- **Performance**: **GO**. Dung lượng payload gửi đi tăng không đáng kể (chỉ thêm một vài số nguyên), không gây thêm bất cứ câu lệnh SQL truy vấn nào.
- **UX**: **GO**. Cho phép admin sửa trực tiếp đơn giá tại cột "Đơn giá" trong giỏ hàng. Cần hiển thị rõ giá gốc để so sánh và có nút reset về giá niêm yết nếu gõ sai.
- **Devil's Advocate**: **GO**. Mặc dù Phương án B tốt hơn cho báo cáo tài chính về mặt kế toán, nhưng thực tế cửa hàng bán lẻ nhỏ NoelFoods ưu tiên tốc độ thanh toán và đàm phán nhanh. Do đó Phương án A là tối ưu và đơn giản nhất.

---

## 4. Chi tiết Thiết kế & Kỹ thuật (Phương án A)

### 4.1. Server-side (Schema & API)

1. **[src/lib/types.ts](file:///home/hoangnhandev/my-project/personal/withly-crm/src/lib/types.ts)**:
   - Cập nhật `createOrderSchema`:
     ```typescript
     export const createOrderSchema = z.object({
       // ... các trường cũ
       items: z
         .array(
           z.object({
             productId: z.number().int().positive(),
             qty: z.number().int().positive("Số lượng phải > 0"),
             price: z.number().int().nonnegative().optional(), // Giá bán tuỳ chỉnh lẻ
           }),
         )
         .min(1),
       // ...
     });
     ```
2. **[src/lib/pos.functions.ts](file:///home/hoangnhandev/my-project/personal/withly-crm/src/lib/pos.functions.ts)**:
   - Trong hàm `createOrder`, khi ánh xạ snapshot:

     ```typescript
     const snapshots: Snapshot[] = data.items.map((item) => {
       const p = prodMap.get(item.productId)!;
       const finalPrice = item.price !== undefined ? item.price : p.salePrice;

       // Cảnh báo nếu bán dưới giá vốn (không throw lỗi vì admin được quyền quyết định)
       if (finalPrice < p.costPrice) {
         // Log cảnh báo hệ thống hoặc ghi audit đặc biệt
       }

       return {
         productId: item.productId,
         qty: item.qty,
         name: p.name,
         unit: p.unit.name,
         price: finalPrice,
         costPrice: p.costPrice,
       };
     });
     ```

### 4.2. Client-side (UI/UX)

1. **[src/routes/ban-hang.tsx](file:///home/hoangnhandev/my-project/personal/withly-crm/src/routes/ban-hang.tsx)**:
   - Cập nhật type `OrderLine` hỗ trợ trường `price` tùy chọn:
     ```typescript
     type OrderLine = { productId: number; qty: number; price?: number };
     ```
   - Cập nhật hàm `addProduct`, `setLines`, `totals` để tính toán dựa trên `l.price ?? productById.get(l.productId)?.salePrice`.
   - Tại bảng hiển thị giỏ hàng, thay vì text đơn giá tĩnh, chuyển sang dạng input nhập số nếu là "Khách lẻ" (hoặc mở rộng cho tất cả khách hàng).
   - Ví dụ cột đơn giá:
     ```tsx
     <Input
       type="number"
       value={l.price !== undefined ? l.price : p.salePrice}
       onChange={(e) => {
         const newPrice = Math.max(0, Number(e.target.value) || 0);
         setPrice(l.productId, newPrice);
       }}
       className="h-8 w-24 text-right px-2"
     />
     ```

---

## 5. Kế hoạch Hiện thực & Rủi ro

- **Rủi ro**: Nhập sai đơn giá do gõ nhầm.
- **Giảm thiểu**:
  - Giới hạn giá trị nhập tối thiểu (lớn hơn 0).
  - Hiển thị dấu hiệu trực quan (ví dụ: đổi màu chữ đơn giá sang màu cam hoặc thêm icon bút chì) để chỉ ra giá này đã bị ghi đè so với giá niêm yết ban đầu.
