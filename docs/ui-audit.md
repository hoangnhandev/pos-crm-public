# UI/UX Audit — Withly POS CRM & Storefront (`pos-crm-demo`)

> **Phạm vi**: Toàn bộ ứng dụng quản trị (`src/`, port 3000) và cửa hàng trực tuyến (`landing/`, port 3001).
> **Tham chiếu**: Issue #2, `impeccable`, `web-design-guidelines`.
> **Ngày cập nhật**: 2026-11-23

---

## 1. Các vấn đề cốt lõi cần loại bỏ hoàn toàn

1. **Xung đột màu chủ đạo**: Màu cam (`orange-600`) và tím/indigo (`#4F46E5`) xuất hiện song song giữa sidebar, nút bấm, giá tiền, badge và trang đăng nhập. Storefront dùng indigo mặc định giống giao diện AI sinh.
2. **Trộn lẫn thương hiệu**: Cửa hàng trực tuyến dùng tên `Withly POS` nhưng vẫn gắn `logo.jpg` của `NOEL FOODS` và link Facebook cũ. Trang đăng nhập dùng icon bông tuyết cam (`Snowflake`) khác với icon trong ứng dụng.
3. **Dùng emoji thay ảnh sản phẩm & ảnh lỗi**: Sản phẩm hiển thị bằng emoji (`🐟`, `🦐`, `📦`) trên nền cam/xám ở lưới POS, bảng hàng hóa và thẻ sản phẩm storefront; có ảnh R2 trả về 404 (`Chả cá thu chiên`).
4. **Bố cục kiểu template**: Trang chủ storefront có headline tô màu chữ, hàng 3 icon tính năng chung chung; Dashboard có 5 KPI gắn badge icon màu mè và 2 biểu đồ lớn trống rỗng khi ít dữ liệu.
5. **Dữ liệu test lộ trên giao diện**: Xuất hiện danh mục `hehe`, `BT-TestCat`, sản phẩm `TEST Tôm hùm (BT)`, khách hàng `BT Quán Test`, `Khách Test Không Turnstile`, và in sẵn tên đăng nhập/mật khẩu demo ngay trên `/login`.
6. **Chi tiết thiếu hoàn thiện**: Lặp tiêu đề `"Tổng quan"` ở cả topbar và nội dung trang; trang Dòng tiền dùng `<input type="date">` hiển thị `mm/dd/yyyy` lệch chuẩn `dd/mm/yyyy`; màn hình POS trên mobile không hiển thị giỏ hàng.

---

## 2. Các vấn đề bổ sung phát hiện qua audit (`impeccable` & `web-design-guidelines`)

| Mức độ | Khu vực | Vấn đề cụ thể | Hướng khắc phục |
| :--- | :--- | :--- | :--- |
| **P0** | Navigation & App Shell (`app-shell.tsx`, `sidebar-nav.tsx`) | Sidebar là danh sách phẳng 9 mục không phân nhóm; topbar chứa thanh tìm kiếm lớn không hoạt động; mobile dùng hamburger drawer thay vì bottom tab bar. | Gom nhóm rõ ràng (`Tổng quan`, `Bán hàng`, `Kho`, `Khách hàng`, `Tài chính`, `Cài đặt`), chuyển `UserMenu` xuống chân sidebar, thay ô tìm kiếm topbar bằng Command Palette (`Ctrl+K`), thêm mobile bottom tab bar 5 mục (`Bán hàng`, `Đơn hàng`, `Hàng hóa`, `Tổng quan`, `Thêm`). |
| **P0** | Storefront Assets & Font (`landing/app/layout.tsx`, `landing/config/site.ts`) | `landing/` chưa nạp font `Be Vietnam Pro`, còn `FacebookMsg` / `ZaloChatButton` rung lắc (`animate-ping`, `animate-shake`), còn sót link Facebook Noel Foods. | Nạp `Be Vietnam Pro` qua `next/font/google`, đồng bộ `WithlyLogo`, gỡ widget rung lắc gây rối, xóa sạch tài sản/liên kết Noel Foods. |
| **P1** | POS Workflow (`src/routes/ban-hang.tsx`) | Thiếu tab lọc danh mục, thiếu phím tắt `F2`/`F9`, khung "Xem trước hóa đơn" chiếm cố định nửa cột phải, mobile chưa có thanh giỏ hàng dính đáy. | Thêm category tabs, phím tắt `F2` (tìm kiếm) / `F9` (thanh toán), mở xem trước hóa đơn bằng `Dialog` theo nhu cầu, thêm sticky bottom cart bar + `Sheet` giỏ hàng cho mobile. |
| **P1** | Dashboard (`src/routes/index.tsx`) | Thiếu danh sách "Cần xử lý" (tồn thấp, đơn chờ xác nhận, đơn chưa thanh toán) và bảng "Đơn hàng gần đây"; `KpiCard` không có so sánh hôm qua hoặc sparkline. | Bổ sung KPI nhỏ gọn (số, % so với hôm qua, sparkline, bỏ icon badge), khối "Cần xử lý", và bảng đơn hàng gần đây; thu gọn empty state biểu đồ. |
| **P1** | List Pages & Side Panels | Click vào dòng trên `Hàng hóa`, `Đơn hàng`, `Hóa đơn`, `Tồn kho` dùng dialog hoặc chưa có side panel; thiếu chọn nhiều (bulk select) và menu hành động gọn; `Khách hàng` dùng `window.confirm`. | Chuẩn hóa `DataTable` dùng chung (toolbar search, filter chips, tabs, bulk select, row click mở `Sheet` chi tiết, menu hành động `DropdownMenu`), thay `window.confirm` bằng `AlertDialog`. |
| **P1** | Dòng tiền & Cài đặt | `dong-tien.tsx` để bảng công nợ chung trang với giao dịch; `cai-dat.tsx` dùng tabs ngang chưa giống sub-nav nhóm. | Tách Công nợ phải thu sang tab riêng trên Dòng tiền, thay date picker sang `dd/mm/yyyy`; tổ chức `Cài đặt` theo bố cục left sub-nav. |
| **P1** | Accessibility & Motion (`web-design-guidelines`, `emil-design-eng`) | Một số icon button thiếu `aria-label`; có `transition-all` cần thay bằng thuộc tính cụ thể; `ProductThumb` thiếu `width`/`height`; thiếu `prefers-reduced-motion`; `formatVND` ở `landing/` viết dính `360.000₫` lệch `72.000 ₫`. | Bổ sung `aria-label`, thay `transition-all` bằng `transition-colors`/`transition-transform`, thêm `active:scale-[0.97]`, thêm `prefers-reduced-motion`, chuẩn hóa `formatVND` thành `72.000 ₫` ở cả hai app. |
| **P2** | Storefront Listing & Checkout | `/san-pham` thiếu category sidebar trên desktop; `ProductCard` chưa có stepper tăng/giảm nhanh; `/gio-hang` và `/dat-hang` xếp 1 cột dọc chưa tách 2 cột rõ ràng. | Thêm category sidebar (desktop) + filter chips (mobile) cho `/san-pham`, thêm quantity stepper trực tiếp trên `ProductCard`, bố cục 2 cột cho giỏ hàng & thanh toán kèm lựa chọn đặt qua Zalo/Hotline. |
