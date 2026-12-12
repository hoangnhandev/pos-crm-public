---
version: alpha
name: Withly POS Design System
description: Clean, light, calm Linear/Stripe-inspired design system for Withly POS CRM and Withly POS online storefront.
colors:
  primary: "#0F766E"
  primary-hover: "#115E59"
  on-primary: "#FFFFFF"
  accent: "#F0FDFA"
  on-accent: "#115E59"
  background: "#F9FAFB"
  surface: "#FFFFFF"
  foreground: "#111827"
  muted: "#F3F4F6"
  muted-foreground: "#525B66"
  border: "#E5E7EB"
  success: "#15803D"
  warning: "#B45309"
  destructive: "#DC2626"
typography:
  page-title:
    fontFamily: Be Vietnam Pro
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: -0.015em
  section-title:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: Be Vietnam Pro
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
  caption:
    fontFamily: Be Vietnam Pro
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.4
rounded:
  sm: 4px
  md: 6px
  lg: 8px
  xl: 12px
  full: 9999px
spacing:
  base: 4px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.23, 1, 0.32, 1)
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.23, 1, 0.32, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.32, 0.72, 0, 1)
---

# DESIGN.md — Withly POS

## Overview

**Withly POS** sử dụng một ngôn ngữ thiết kế thống nhất trên cả hai bề mặt:

- **Admin App (`src/`, port 3000)**: Withly POS CRM — công cụ quản lý bán hàng tại quầy (POS), đơn hàng, hóa đơn, kho hàng, khách hàng và dòng tiền cho cửa hàng bán lẻ tại Việt Nam.
- **Online Storefront (`landing/`, port 3001)**: Cửa hàng trực tuyến của Withly POS — khách hàng tìm sản phẩm, thêm vào giỏ và đặt hàng giao nhanh.

Triết lý thẩm mỹ: **sạch, sáng, điềm tĩnh và hiệu quả cao** (Linear / Stripe dashboard). Mật độ thông tin gọn gàng cho thao tác hàng ngày, tiếng Việt rõ ràng, số liệu thẳng hàng.

## Colors

Hệ thống dùng bề mặt trắng/xám trung tính và **chỉ 1 màu chủ đạo (Deep Teal `#0F766E`)** cho hành động chính, liên kết nổi bật và trạng thái đang chọn. Màu xanh lá, hổ phách và đỏ chỉ dùng cho trạng thái nghiệp vụ.

- **Primary (`#0F766E`)**: Nút hành động chính (Thanh toán, Tạo đơn, Lưu, Đặt hàng), chỉ báo mục đang chọn, vòng focus. Độ tương phản đạt `5.47:1` trên nền trắng (WCAG AA).
- **Accent Tint (`#F0FDFA`) & On-Accent (`#115E59`)**: Nền nhấn nhẹ cho mục đang hoạt động trên sidebar, tab hoặc phương thức thanh toán được chọn.
- **Neutral Surfaces (`#F9FAFB` background, `#FFFFFF` card/surface, `#F3F4F6` muted, `#E5E7EB` border)**: Tạo phân tầng bằng viền `1px` sắc nét và chênh lệch nền nhẹ.
- **Status Only**: Thành công/Đã trả/Đủ hàng (`#15803D`), Chờ xác nhận/Sắp hết/Công nợ (`#B45309`), Hết hàng/Hủy/Lỗi (`#DC2626`).

## Typography

- **Font duy nhất**: `Be Vietnam Pro` — hiển thị đầy đủ và sắc nét dấu tiếng Việt ở mọi kích thước.
- **Số liệu & Tiền tệ**: Bắt buộc dùng `font-variant-numeric: tabular-nums`. Tiền tệ hiển thị dạng `72.000 ₫` (dấu chấm ngăn hàng nghìn, khoảng trắng không ngắt trước `₫`). Ngày hiển thị dạng `dd/mm/yyyy`.
- **Thang kích thước tối đa 4 bậc**:
  1. `20px` SemiBold — Tiêu đề trang (`PageHeader`)
  2. `16px` SemiBold — Tiêu đề khối / Card / Bảng
  3. `14px` Regular/Medium — Nội dung, bảng dữ liệu, nút, ô nhập
  4. `12px` Medium — Nhãn phụ, tiêu đề cột bảng, chú thích

## Layout

- **Lưới spacing**: Bội số `4px` và `8px` (`4px`, `8px`, `16px`, `24px`, `32px`).
- **Admin App Shell**:
  - Sidebar trái gọn (`224px` mở rộng, `64px` thu gọn icon-only), chia nhóm (`Tổng quan`, `Bán hàng`, `Kho`, `Khách hàng`, `Tài chính`, `Cài đặt`), logo ở đầu và menu tài khoản ở đáy.
  - Topbar mảnh chứa nút mở Command Palette (`Ctrl+K`) và ngày hôm nay (`dd/mm/yyyy`), **không lặp tiêu đề trang**.
  - Mobile (`< 768px`): Thanh tab đáy 5 mục (`Bán hàng`, `Đơn hàng`, `Hàng hóa`, `Tổng quan`, `Thêm`).
- **Storefront**: Khung nội dung `max-w-6xl`, lề trái/phải đồng đều ở `1440px`, `1024px` và `390px`.

## Elevation & Depth

- Thiết kế phẳng kiểu Linear/Stripe: phân tách khối bằng đường viền `1px solid #E5E7EB` thay vì đổ bóng lớn.
- Card tĩnh không dùng bóng đổ (`shadow-none`). Chỉ dùng bóng nhẹ (`shadow-sm` / `shadow-md`) cho thành phần nổi (`Popover`, `Dialog`, `Sheet`, `DropdownMenu`).

## Shapes

- **Border radius mặc định**: `8px` (`--radius: 0.5rem`) cho card, nút bấm, ô nhập, hộp thoại.
- **Thành phần nhỏ**: `6px` cho tab item, nút chọn; `9999px` cho pill trạng thái và avatar tròn.

## Motion & Micro-interaction

- Chỉ animate `transform` và `opacity`; không bao giờ dùng `transition: all`.
- Nút bấm có phản hồi nhấn `active:scale-[0.97]` trong `150ms` với đường cong `cubic-bezier(0.23, 1, 0.32, 1)`.
- **Command Palette (`Ctrl+K`)** và các thao tác kích hoạt bằng phím tắt (`F2`, `F9`) mở/đóng tức thì, không animation.
- Tôn trọng tuyệt đối `@media (prefers-reduced-motion: reduce)`.

## Voice & Content Strategy

- Ngôn ngữ 100% tiếng Việt tự nhiên, ngắn gọn, trực diện; dùng dấu `…` thay cho `...` ở placeholder và trạng thái tải.
- Nhãn nút mô tả hành động cụ thể (`Lưu sản phẩm`, `Xác nhận đơn`, `Thanh toán`), tránh chung chung (`OK`, `Gửi`).
- Trạng thái rỗng nhỏ gọn, nêu rõ việc cần làm tiếp theo; thông báo lỗi nêu rõ nguyên nhân và bước xử lý.

## Components

- **Iconography**: Chỉ dùng một bộ `lucide-react` (`16px–20px`). Tuyệt đối không dùng emoji ở bất kỳ vị trí nào trong UI.
- **Ảnh sản phẩm**: Ảnh chụp thật (`object-cover`); nếu thiếu hoặc tải lỗi, hiển thị khung nền trung tính `--muted` kèm icon `Package` và tên sản phẩm.
- **Data Table**: Một mẫu chung cho các trang danh sách — thanh công cụ tìm kiếm, chip lọc, tab trạng thái, chọn nhiều, cột số căn phải (`tabular-nums`), menu hành động, click dòng mở side panel (`Sheet`) chi tiết.
- **KPI Card**: Số liệu lớn, biến động so với hôm qua, sparkline gọn; không gắn hộp icon màu mè.

## Do's and Don'ts

- **Do**: Dùng CSS tokens từ `src/styles.css` và `landing/app/globals.css`; gắn `aria-label` cho mọi nút chỉ có icon; giữ vòng focus `focus-visible:ring-2` rõ ràng; hỗ trợ đầy đủ trạng thái loading/empty/error ở `1440px`, `1024px`, `390px`.
- **Don't**: Không hardcode `orange-*`, `indigo-*`, `purple-*`, `slate-*`; không dùng emoji trong UI; không lặp tiêu đề trang giữa topbar và thân trang; không hiển thị thông tin đăng nhập demo trên màn hình `/login`.
