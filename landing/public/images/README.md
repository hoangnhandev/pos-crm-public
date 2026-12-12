# Image assets — cần tạo trước go-live

SVG placeholder đã có sẵn (`favicon.svg`, `images/product-placeholder.svg`) để build
không bị lỗi thiếu file. Hero hiện dùng `images/hero-banner.webp`; các ảnh còn lại theo
spec dưới đây cần được bổ sung trước khi go-live — xem "Operational Readiness" trong
`plans/260806-withly-storefront/plan.md`.

Không thể generate ảnh raster (JPG/PNG) tự động trong môi trường này (ai-multimodal
image-gen cần `python3-venv` + Gemini billing, không có sẵn trong sandbox này). Dùng
prompt dưới đây với ChatGPT/Midjourney/Gemini hoặc thiết kế thủ công.

## 1. Hero Banner (đã có) — `images/hero-banner.webp`

```
Đã tạo ảnh hero với nền bán lẻ đa ngành, khoảng trống bên trái cho nội dung và CTA.
Không thay thế asset này trừ khi có ảnh thương hiệu/chụp sản phẩm chính thức.
```

## 2. OG Image (1200×630) — `images/og-default.jpg`

```
Open Graph image for "Withly POS" frozen food store. 1200x630px.
Orange accent (#ea580c) on white. "Withly POS" text centered, subtitle "Bán lẻ đa ngành chất lượng".
3-4 food products around text. Snowflake/frost elements. Legible at thumbnail size. JPG.
```

## 3. Product Placeholder (1000×1000) — `images/product-placeholder.png`

SVG version đã có (`product-placeholder.svg`). Nếu cần PNG:

```
Placeholder for food product without photo. 1000x1000px square.
Light gray (#f8fafc) background. Centered food icon outline (#94a3b8).
Text "Ảnh đang cập nhật" below icon. Orange corner accent (#ea580c). PNG.
```

## Sau khi có ảnh thật

1. Đặt file vào `landing/public/images/`
2. Cập nhật `landing/app/layout.tsx` — đổi `openGraph.images` / `twitter.images` path
   nếu tên file khác `og-default.jpg`
3. Cập nhật `landing/app/page.tsx` hero section nếu cần thêm `<Image>` cho hero-banner
4. Rebuild + verify `grep 'og:image' out/index.html`
