# NoelFoods CRM — Lovable.dev UI Prompts

> Bộ prompt tạo UI bằng lovable.dev. Paste theo thứ tự: Prompt 1 (foundation) trước, rồi iterate từng màn hình.
> Ngôn ngữ hướng dẫn: tiếng Anh (Lovable hiểu tốt nhất). UI labels: tiếng Việt 100%.

## ⚠️ Constraints quan trọng (đọc trước)

1. **Lovable sinh UI + MOCK DATA chỉ**. KHÔNG yêu cầu Lovable kết nối backend thật. API integration sẽ viết tay trong `/frontend/src/services` (Phase 01-03).
2. **KHÔNG yêu cầu Lovable sinh keyboard flow POS** (F2/F3/Enter/Esc). POS sẽ hand-edit sau, FREEZE khỏi regenerate.
3. Khi Lovable regenerate: nó an toàn trong `/generated` + `/pages`. Giữ `/pos` + `/services` viết tay.
4. **Tiền tệ VND integer**, format `1.234.567 ₫` (Intl.NumberFormat `vi-VN`). KHÔNG decimal.
5. **Tất cả labels tiếng Việt**: Tổng quan, Hàng hóa, Tồn kho, Bán hàng, Đơn hàng, Hóa đơn, Khách hàng, Dòng tiền, Cài đặt.
6. Font **Be Vietnam Pro** (Google Fonts) — hỗ trợ dấu tiếng Việt.
7. Sample data thực tế: cá viên chiên, chả cá, tôm sú, mực thanh trà, xiên que...

## Cách dùng

1. Tạo project mới trên lovable.dev → paste **Prompt 1** → generate.
2. Chat tiếp từng **Prompt 2-7** để build từng màn hình (iterate).
3. Export code → merge vào `/frontend/src/generated` + `/pages` (giữ `/services` + `/pos` viết tay).

---

## PROMPT 1 — Foundation, Design System & App Shell

_(paste đầu tiên)_

```
Build a desktop-first internal CRM admin panel called "NoelFoods CRM" for a Vietnamese frozen-food warehouse owner (products like fried fish balls, fish cakes, shrimp). This is an internal tool for ONE admin.

Tech stack: React 18 + Vite + TypeScript + Tailwind CSS + shadcn/ui (Radix-based) + recharts + react-router-dom + lucide-react icons.

DESIGN SYSTEM:
- Brand: NoelFoods — warm, professional, energetic frozen-food wholesale. Modern SaaS dashboard look.
- Primary color: orange #EA580C (Tailwind orange-600). Configure Tailwind/CSS variables so primary = orange scale (50-950). Buttons, active states, focus rings use orange.
- Surfaces: white cards, slate-50 page background, slate-200 borders.
- Semantic: success #16A34A (green), warning #EA580C (orange-600), danger #DC2626 (red), info #FED7AA (orange-200).
- Font: "Be Vietnam Pro" from Google Fonts (weights 400/500/600/700). Set as global sans-serif. Supports Vietnamese diacritics.
- Locale vi-VN. ALL UI labels in Vietnamese. Currency VND, formatted as "1.234.567 ₡" via Intl.NumberFormat('vi-VN', {style:'currency', currency:'VND'}). Show whole đồng, no decimals.
- Desktop-first, dense data UI. Max content width ~1440px, centered.

LAYOUT (App Shell):
- Fixed LEFT sidebar (~240px), white bg, subtle right border. Logo block at top: orange snowflake/package icon + "NoelFoods" wordmark (bold).
- Sidebar nav items (Vietnamese, lucide icons, orange-50 bg + orange-600 text + left orange border when active):
  • Tổng quan — LayoutDashboard
  • Hàng hóa — Package
  • Tồn kho — Warehouse
  • Bán hàng — ShoppingCart
  • Đơn hàng — ReceiptText
  • Hóa đơn — FileText
  • Khách hàng — Users
  • Dòng tiền — Wallet
  • Cài đặt — Settings
- Collapsible sidebar toggle (icon-only mode) optional.
- Top bar (sticky): left = current page title (bold, slate-800); center = global search input "Tìm kiếm sản phẩm, đơn hàng..."; right = today's date (dd/MM/yyyy) + avatar chip "Admin" with orange ring.
- Main content: padded (p-6), slate-50 bg.

ROUTING: react-router with routes for each menu item above. Each page = placeholder showing its title in an h1 + "Đang phát triển" badge for now, EXCEPT build a real Dashboard (Prompt 2 comes next).

REUSABLE COMPONENTS (shadcn-based, build now):
- PageHeader (title + optional action button)
- StatCard (label, big value, delta %, icon, trend color)
- DataTable (sortable columns, pagination, row hover, status badges, search)
- StatusBadge (variants: cam=chờ, xanh=hoàn thành, đỏ=nợ/quá hạn)
- MoneyText (formats integer VND)
- EmptyState (icon + message + CTA button)

Make it polished, production-quality, consistent spacing (Tailwind), rounded-xl cards, soft shadows. Vietnamese text everywhere. Use mock data only (no backend).
```

---

## PROMPT 2 — Dashboard (Tổng quan)

```
Build the "Tổng quan" (Dashboard) page — the landing page after login.

Top row: 4 StatCards (grid 4 cols):
1. "Doanh thu hôm nay" — value 12.450.000 ₫, icon ShoppingCart orange, trend +8% green
2. "Lãi gộp hôm nay" — 3.820.000 ₡, icon TrendingUp green, trend +5%
3. "Đơn chờ xử lý" — 7, icon Clock orange, neutral
4. "Sản phẩm sắp hết" — 4, icon AlertTriangle red, pulse animation

Second row (2 cols):
- LEFT (2/3 width): Line chart "Doanh thu 7 ngày qua" (recharts LineChart, orange line, x-axis days T2-T8, y-axis VND, tooltip in ₫). Data: [8.2M,9.1M,7.5M,11.3M,10.2M,12.4M,12.45M].
- RIGHT (1/3): Bar chart "Tồn kho theo nhóm" (recharts BarChart, orange bars): Cá viên 320, Chả cá 180, Tôm 95, Mực 60.

Third row (2 cols):
- LEFT: Card "⚠️ Cảnh báo tồn kho" — table of low-stock products with red badge:
  Cá viên chiên 500g (còn 8, min 20), Tôm sú IQF (còn 5, min 15), Chả cá thu (còn 3, min 10). Each row red-tinted.
- RIGHT: Card "Đơn hàng gần đây" — list of 5 recent orders: mã #DH-1024, khách, tổng tiền, status badge (xanh Hoàn thành / cam Đang xử lý / đỏ Chờ thanh toán).

Use the StatCard/DataTable components. Format all money as ₫. Vietnamese only. Responsive grid (collapse to 2 cols then 1 on smaller widths).
```

---

## PROMPT 3 — Hàng hóa & Tồn kho (Products + Inventory)

```
Build TWO pages: "Hàng hóa" (Products master data) and "Tồn kho" (Inventory levels).

"Hàng hóa" page:
- PageHeader "Hàng hóa" + button "➕ Thêm sản phẩm" (orange primary).
- Toolbar: search input "Tìm theo tên hoặc mã SP", filter chips (Tất cả / Cá viên / Chả cá / Tôm / Mực), category filter.
- DataTable columns: Ảnh | Mã SP | Tên sản phẩm | Đơn vị | Giá vốn | Giá bán | Tồn kho | Trạng thái | Hành động (edit/delete icons).
- Sample rows (Vietnamese frozen food):
  • CV01 | Cá viên chiên 500g | hộp | 25.000 | 35.000 | 320 | Đang bán
  • CC01 | Chả cá thu 1kg | kg | 85.000 | 120.000 | 180 | Đang bán
  • TS01 | Tôm sú IQF 1kg | kg | 145.000 | 195.000 | 5 | Sắp hết (red badge)
  • MT01 | Mực thanh trà 500g | hộp | 52.000 | 78.000 | 60 | Đang bán
- "Thêm sản phẩm" opens a dialog/sheet: Tên, Mã SP (auto-suggest), Đơn vị (hộp/kg/túi), Giá vốn, Giá bán, Tồn kho tối thiểu, Danh mục, upload ảnh. Inline validation Vietnamese: "Tên không được để trống", "Giá phải lớn hơn 0".

"Tồn kho" page:
- PageHeader "Tồn kho" + button "📥 Nhập hàng" (opens phiếu nhập) + "📤 Xuất hàng".
- Summary cards top: Tổng giá trị tồn (kho), Tổng số loại SP, SP sắp hết (count red), SP hết hàng (count).
- DataTable: Mã SP | Tên | Tồn hiện tại | Tồn tối thiểu | Trạng thái (badge: xanh Đủ / cam Thấp / đỏ Hết) | Giá trị tồn (tồn × vốn).
- Rows where tồn < min → red-tinted with AlertTriangle icon.
- "Nhập hàng" dialog: chọn SP (combobox search), số lượng nhập, ghi chú → preview "Tồn sẽ tăng từ X → Y".

All money ₫. Vietnamese only. Use DataTable component.
```

---

## PROMPT 4 — Bán hàng / POS (Sales)

```
Build the "Bán hàng" (POS / point of sale) page — optimized for FAST order entry by mouse + simple clicks. (Note: advanced keyboard shortcuts will be added manually later — build clean mouse-based flow with accessible inputs.)

LAYOUT: two columns (left 60% / right 40%), full height, no page scroll.

LEFT column:
- Customer selector at top: combobox "Chọn khách hàng" with search (default shows "Khách lẻ" as first option). Shows selected customer name + phone.
- Product picker: search input "Tìm sản phẩm (mã hoặc tên)..." + a grid of product cards (photo, name, price, stock qty small). Clicking a card adds 1 unit to the order below.
- Order line items table (editable): SP | Đơn giá | SL (− / + stepper buttons + number input) | Thành tiền | 🗑 xóa. Auto-recalc on qty change. If SL > stock, show yellow warning "Vượt tồn kho (còn X)" but allow continue.

RIGHT column (order summary, sticky):
- Card "Tóm tắt đơn hàng":
  - Số mặt hàng: N
  - Tổng tiền hàng: ... ₫
  - Giảm giá (input): ... ₫
  - VAT (toggle + %, default off): ... ₫
  - Big TOTAL line: "Tổng cộng: X.XXX.XXX ₡" (orange, bold, large)
  - Payment method radio: Tiền mặt / Chuyển khoản
  - Button "Tạo đơn & In hóa đơn" (large orange primary, full width) + secondary "Lưu nháp".
- Below: mini live invoice preview (what will print) — logo NoelFoods, mã đơn (auto), ngày, khách, bảng SP, tổng.

Sample products: Cá viên chiên 500g 35.000, Chả cá thu 85.000/kg... Format all money ₫. Vietnamese only. Make the order entry FAST and satisfying (snappy click feedback, large click targets ≥40px).
```

---

## PROMPT 5 — Đơn hàng & Hóa đơn (Orders + Invoices)

```
Build TWO pages: "Đơn hàng" (Orders list) and "Hóa đơn" (Invoices).

"Đơn hàng" page:
- PageHeader "Đơn hàng" + button "➕ Tạo đơn" (links to Bán hàng).
- Toolbar: search by mã đơn/khách, filter status chips (Tất cả / Đang xử lý / Hoàn thành / Đã hủy), date range.
- DataTable: Mã đơn (#DH-1024) | Khách hàng | Ngày (dd/MM/yyyy) | Số SP | Tổng tiền | Trạng thái (badge) | Thanh toán (Đã trả / Nợ red) | Hành động (xem/in/hủy).
- Sample rows with mixed statuses. Clicking a row opens order detail sheet: full line items, customer info, payment, timeline status, buttons "In hóa đơn", "Hủy đơn" (confirm dialog).
- Hủy đơn after completion → show note "Đơn đã hủy, tồn kho đã hoàn lại" (state handling, mock).

"Hóa đơn" page:
- PageHeader "Hóa đơn" + filter by date.
- DataTable: Số hóa đơn (#HĐ-00231) | Mã đơn | Khách | Ngày phát hành | Tổng tiền | Trạng thái (Đã phát hành xanh / Đã hủy cam) | Hành động (xem / in PDF).
- Click row → invoice detail page in A5 vertical format:
  • Header: logo "NoelFoods" + "HÓA ĐƠN BÁN HÀNG", số HĐ, ngày phát hành.
  • Khách hàng block: tên, SĐT, địa chỉ.
  • Table: STT | Tên SP | SL | Đơn giá | Thành tiền.
  • Footer: Tổng tiền hàng, VAT (if any), TỔNG CỘNG (bold), hình thức TT (Tiền mặt/CK), "Người lập: Admin".
  • Note: "Đã phát hành — không thể chỉnh sửa" badge. Button "🖨 In / Tải PDF" + "Hủy hóa đơn (phiếu điều chỉnh)".
- Design invoice print-friendly (white, clean, A5 aspect ratio ~148mm wide).

All money ₫, dates dd/MM/yyyy. Vietnamese only.
```

---

## PROMPT 6 — Khách hàng (Customers)

```
Build the "Khách hàng" page — customer management.

- PageHeader "Khách hàng" + button "➕ Thêm khách hàng" (orange).
- Toolbar: search "Tìm theo tên/SĐT", filter by tags (VIP / Thường / Khách lẻ).
- Summary cards: Tổng khách hàng, Khách VIP, Nợ tích lũy (red), Khách mới tháng này.
- DataTable: Ảnh/avt | Tên | SĐT | Địa chỉ | Tổng đơn | Doanh thu tích lũy | Nợ hiện tại (red if >0) | Tags (VIP badge orange) | Hành động.
- Sample: Chị Hồng (0912xxx, Q7, 24 đơn, 85M₫), Quán nhậu A (0908xxx, Bình Thạnh, 56 đơn, 210M₫, nợ 2.3M₫), etc.
- "Thêm khách hàng" dialog: Tên, SĐT (format 0xxx), Địa chỉ, Ghi chú, Tag. Inline validation Vietnamese.
- Row click → customer detail sheet: info, tabs (Lịch sử đơn hàng / Công nợ / Ghi chú).

Money ₡, Vietnamese only. Use DataTable + EmptyState.
```

---

## PROMPT 7 — Dòng tiền (Money Flow / Reports)

```
Build the "Dòng tiền" page — financial overview, profit/loss report.

- PageHeader "Dòng tiền" + date range selector (Hôm nay / Tuần này / Tháng này / Tùy chọn).
- Top summary cards (4):
  • Doanh thu (khoảng thời gian)
  • Tiền nhập hàng (chi)
  • Lãi gộp (doanh thu − vốn, green/red)
  • Tiền ròng (dòng tiền thực)
- Section "Báo cáo lãi/lỗ":
  - Bar chart doanh thu vs vốn theo ngày/tuần (recharts, orange = doanh thu, slate = vốn).
  - Table top sản phẩm theo lợi nhuận: SP | SL bán | Doanh thu | Vốn | Lãi gộp | % lãi. Highlight red rows if lỗ (bán dưới vốn).
- Section "Dòng tiền chi tiết":
  - Two-column list: TIỀN THU (xanh, đơn hàng thanh toán) | TIỀN CHI (orange, nhập hàng, chi phí). Each entry: ngày, nội dung, số tiền.
- Footer note: "Thuế VAT sẽ được thêm ở phiên bản sau" (muted).
- Export hint: button "📥 Xuất PDF" (disabled/mock for now).

Money ₫, dates dd/MM/yyyy. Vietnamese only. Charts use recharts with orange palette.
```

---

## PROMPT 8 — Cài đặt (Settings)

```
Build the "Cài đặt" (Settings) page — admin configuration. Layout: LEFT vertical tab nav (or top Tabs) + RIGHT content panel. ONE admin (NO multi-user/role/permission settings).

Sections (Vietnamese), each = a Card with title + form + "Lưu" button (orange primary):

1. "Hồ sơ cửa hàng" (Store profile) — printed on invoices:
   - Tên cửa hàng: NoelFoods (text)
   - Logo (upload + preview, square)
   - Địa chỉ, SĐT, Email
   - Mã số thuế (MST) — optional
   - Dòng chữ chân hóa đơn (e.g. "Cảm ơn quý khách!")

2. "Tài khoản" (Account):
   - Tên đăng nhập: admin (readonly)
   - Đổi mật khẩu: Mật khẩu hiện tại / Mật khẩu mới / Xác nhận mật khẩu — with strength meter.
   - Yellow note box: "Nếu quên mật khẩu, phục hồi qua Dokku CLI — xem docs/security-runbook."

3. "Hóa đơn" (Invoice settings):
   - Ký hiệu hóa đơn (e.g. "NF26")
   - Số hóa đơn bắt đầu (e.g. 1) + preview "Hóa đơn tiếp theo: #HĐ-00001"
   - VAT mặc định: 0% / 8% / 10% (radio, default 0%)
   - Khổ in mặc định: A5 / A4 (radio, default A5)

4. "Danh mục & Đơn vị" (Categories & Units):
   - Danh mục sản phẩm: editable chip list (Cá viên, Chả cá, Tôm, Mực, Xiên que) — add/remove inline.
   - Đơn vị tính: editable chip list (hộp, kg, túi, vỉ, thùng) — add/remove inline.

5. "Tồn kho" (Inventory):
   - Tồn tối thiểu mặc định (default min_stock for new products): number
   - Bật cảnh báo tồn thấp (toggle, on)

6. "Cảnh báo & Email" (Alerts & Email) — backup-fail/disk/lockout alerts:
   - Bật email cảnh báo (toggle)
   - Email nhận cảnh báo
   - SMTP: host, port, user, password (masked + show/hide toggle), from address
   - "Gửi email thử" button.

7. "Sao lưu" (Backup):
   - Lịch: "Hằng ngày lúc" (time picker)
   - Offsite (R2/S3): endpoint, bucket, access key (masked), secret (masked)
   - Mã hóa backup (toggle, ON + locked/disabled)
   - "Sao lưu ngay" button + card trạng thái: lần sao lưu cuối (thời gian + thành công/thất bại badge).
   - Note link: "Xem runbook khôi phục"

8. "Hệ thống" (System):
   - Phiên bản app (readonly)
   - "Xuất dữ liệu (JSON)" button.
   - Danger zone (red bordered card): chỉ ghi chú "Xóa dữ liệu liên hệ admin qua runbook" — KHÔNG cho nút xóa.

Use shadcn Tabs + Form + Input + Switch + InputPassword. Helper text Vietnamese under each field. Secret fields = password type with show/hide. Money/dates Vietnamese. Keep it clean and not overwhelming.
```

---

## PROMPT 9 — Đăng nhập (Login)

```
Build a full-screen "Đăng nhập" (Login) page — the ONLY public route, shown BEFORE the AppShell. ONE admin account, NO registration, NO forgot-password link (note explains recovery is out-of-band). Tech: TanStack Router route /login rendered OUTSIDE the AppShell layout; auth via TanStack Start server function setting an HttpOnly session cookie. Mock the auth call for now (success → redirect to "/").

LAYOUT (centered, full viewport, NO sidebar/topbar):
- Background: warm gradient (orange-50 → amber-50) or subtle frozen-food hero on the right half (split-screen). Desktop centered card max-w-md.
- Card (white, rounded-2xl, soft shadow, p-8):
  • Logo block top: orange gradient rounded square with Snowflake icon + "NoelFoods" wordmark (bold) + "CRM" subtitle.
  • Heading "Đăng nhập" (text-xl font-bold slate-800) + subtext "Đăng nhập để quản lý kho và dòng tiền" (muted).
  • Form (react-hook-form + zod):
    - "Tên đăng nhập" input (autofocus, autocomplete username).
    - "Mật khẩu" input (type password + Eye show/hide toggle, autocomplete current-password).
    - Row: "Ghi nhớ đăng nhập" checkbox (left) — optional.
    - Submit button "Đăng nhập" (orange primary #EA580C, full width, h-11, bold). Shows "Đang đăng nhập..." + spinner + disabled while submitting.
  • Error alert (red) above form on failure: "Tên đăng nhập hoặc mật khẩu không đúng." On rate-limit: "Quá nhiều lần thử. Vui lòng thử lại sau 15 phút."
  • Footer note (muted, small): "Chỉ dành cho quản trị viên. Nếu quên mật khẩu, liên hệ phục hồi qua Dokku CLI (xem security-runbook)." (NO clickable forgot-link.)

BEHAVIOR / STATES:
- Pressing Enter submits. Tab order: username → password → button.
- Loading: button disabled + spinner; inputs disabled.
- Success: await mock server function → redirect to "/" (Tổng quan).
- If already authenticated (cookie present) → redirect to "/" immediately.
- Validation (zod, Vietnamese inline errors): "Tên đăng nhập không được để trống", "Mật khẩu phải có ít nhất 8 ký tự".
- Accessible: labels via shadcn Label, focus ring orange, aria-invalid on error.

DESIGN: Be Vietnam Pro font, tông cam primary, consistent with app shell. Vietnamese 100%. Make it feel trustworthy and polished (frozen-food wholesale admin). NO multi-user/role UI, NO "Đăng ký" link.
```

---

## ✅ Checklist sau khi Lovable generate

- [ ] Font Be Vietnam Pro load đúng, dấu tiếng Việt OK (test: "Cá viên chiên — Hóa đơn").
- [ ] Tất cả labels tiếng Việt (không lẫn English: "Add product" → "Thêm sản phẩm").
- [ ] Tiền format ₫ nguyên đồng (KHÔNG decimal, KHÔNG float hiển thị).
- [ ] Tông cam primary nhất quán (buttons, active nav, focus).
- [ ] Warning hierarchy: đỏ=critical (hết hàng/nợ), cam=warning, xanh=success.
- [ ] Export code → copy vào `/frontend/src/generated` + `/pages`. KHÔNG đè `/services` + `/pos`.
- [ ] POS keyboard flow (F2/F3/Enter/Esc) → hand-edit trong `/pos` (FREEZE).
- [ ] API integration → viết tay `/services` (fetch wrapper, types) Phase 01-03.
