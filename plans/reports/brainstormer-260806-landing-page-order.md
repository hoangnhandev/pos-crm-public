# Brainstorm — Landing Page bán hàng + đơn web vào CRM

**Date:** 2026-08-06
**Status:** Agreed — chờ tạo implementation plan

## 1. Problem statement

Cần landing page public cho NoelFoods: hiển thị SP + giá + ảnh, cho khách đặt hàng không cần đăng nhập, đơn hiện trong danh sách đơn hàng của CRM.

Constraints (user-fixed):

- Stack landing: Next.js 16 (16.2+, stable hiện tại) + React 19 + Tailwind v4 + shadcn/ui
  - Turbopack default ở 16 → build CI nhanh, không cần config
  - `output: 'export'` vẫn được hỗ trợ ở 16 → kiến trúc không đổi
  - Verify ở P2: `shadcn init` trên Next 16 + Tailwind v4
- Deploy: Cloudflare Pages (thay thế landing Vercel hiện tại tại `noelfoods.store`)
- CRM: đã live tại `manage.noelfoods.store` (Dokku, VPS `contabo_withly_vn`)
- Không auth, giỏ hàng localStorage
- Có SEO
- Monorepo (cùng repo CRM)

## 2. Hiện trạng (verified từ code + DB production)

| Fact | Nguồn |
|---|---|
| CRM = TanStack Start + Vite + Prisma/Postgres, KHÔNG phải Next | `vite.config.ts`, `src/routes/` |
| Landing cũ đang chạy Vercel tại `www.noelfoods.store` | `docs/deployment-summary.md` |
| `Order.customerId` + `Order.createdBy` NOT NULL | `prisma/schema.prisma` |
| `createOrder` POS = 1 tx: FOR UPDATE → validate tồn → movement −qty → Invoice gap-free → audit | `src/lib/pos.functions.ts` |
| `OrderStatus` chỉ có PROCESSING/DONE/CANCELLED — thiếu trạng thái chờ xác nhận | schema |
| 68 SP active; **chỉ 2 SP tồn > 0**; `Order` = 0 rows (kho chưa nhập thật) | psql production |
| 67/68 SP đã có `imageUrl` R2 → không cần generate ảnh SP | psql production |
| Danh mục lệch: `Không xác định` 52, `LC FOODS` 15, `SGN (Ô NGON)` 1 | psql production |

**Hệ quả quan trọng:** đơn web KHÔNG được đi qua `createOrder` POS. Endpoint public + spam → trừ tồn sai và đốt `InvoiceSequence` (số hóa đơn gap-free, không hồi được).

## 3. Approaches đã đánh giá

Tầng render/data của landing:

| | A. Next static export (`output: 'export'`) | B. Next SSR/ISR trên CF Workers (OpenNext) | C. SPA client-fetch |
|---|---|---|---|
| SEO | Tốt nhất — HTML tĩnh có sẵn giá + JSON-LD | Tốt | Kém |
| Data tươi | Lệch tới rebuild (bù bằng client refresh) | Tươi | Tươi |
| CRM sập | Landing vẫn sống | Trang sập/stale | Grid rỗng |
| Setup | Native CF Pages, 0 adapter | Thêm lớp adapter dễ vỡ | Đơn giản |

**Chọn A + progressive enhancement.** B là over-engineering cho shop ~68 SP. C loại vì SEO.

Ghi chú làm rõ: "HTML tĩnh" là output artifact, Next vẫn là công cụ build (routing, `metadata` API, `sitemap.ts`, fetch build-time). Đánh đổi: không có ISR / Server Actions / Route Handlers / middleware / `next/image` optimization — đều không cần.

## 4. Giải pháp chốt

### 4.1 Cấu trúc repo

```
noelfoods-crm/
├── src/        → CRM (Dokku build từ root — KHÔNG đổi)
└── landing/    → Next 16 (16.2+), package.json + lockfile RIÊNG
                 CF Pages root directory = landing/
```

Không dùng bun workspaces — sửa `package.json` root có rủi ro vỡ build Dokku production.

### 4.2 Sitemap

| Route | Nội dung | SEO |
|---|---|---|
| `/` | Hero, SP nổi bật, USP, CTA, hotline | JSON-LD `LocalBusiness` + `Organization` |
| `/san-pham` | Grid đầy đủ + search (+ filter danh mục nếu đã dọn) | JSON-LD `ItemList` |
| `/gio-hang` | Giỏ localStorage, sửa qty | `noindex` |
| `/dat-hang` | Form tên/SĐT/địa chỉ/ghi chú + Turnstile | `noindex` |
| `/dat-hang/thanh-cong` | Mã đơn (client state) + "shop gọi xác nhận, COD" | `noindex` |
| `/lien-he` | Hotline, Zalo, FB, địa chỉ, giờ mở cửa, Maps | JSON-LD `LocalBusiness` + `ContactPoint` |
| `/gioi-thieu` | Câu chuyện shop, cam kết | — |
| `/chinh-sach` | Giao hàng, đổi trả, bảo mật | — |

**Quyết định:** KHÔNG làm `/san-pham/[slug]` (user chốt). Đánh đổi: mất nguồn organic long-tail theo tên SP. Có thể thêm sau, không phá kiến trúc.

`/lien-he` không có form — chỉ hotline/Zalo/FB (tránh thêm surface spam).

Thông tin shop (hotline, địa chỉ, Zalo, FB, giờ mở cửa) đặt trong `landing/config/site.ts`, dùng chung cho UI + JSON-LD + metadata.

### 4.3 API public trên CRM

| Endpoint | Chi tiết |
|---|---|
| `GET /api/public/products` | `WHERE active` (tạm bỏ điều kiện tồn > 0 — user chốt). Trả `{id, slug, name, price, unit, category, imageUrl}`. KHÔNG trả `costPrice`, KHÔNG trả số tồn. `Cache-Control: public, s-maxage=60` |
| `POST /api/public/orders` | Turnstile + rate-limit IP + cap qty/số item. Server tính lại giá từ DB, bỏ qua giá client |

CORS allowlist: `noelfoods.store`, `www.noelfoods.store`, `*.pages.dev`.

### 4.4 Đơn web trong CRM

Migration (backward-compatible):

1. `OrderStatus` += `NEW`
2. `Order.source` enum `OrderSource {POS, WEB}` default `POS`
3. Seed system user `web` (STAFF, hash random không login được) — vì `createdBy` NOT NULL

Tạo đơn: find-or-create `Customer` theo phone (`tag: LE`, lưu address) → `Order{source:WEB, status:NEW, payment:DEBT, paymentMethod:CASH}` + OrderItems snapshot → **KHÔNG** InventoryMovement, **KHÔNG** Invoice → Telegram notify.

`/don-hang`: filter "Đơn web". **Xác nhận** → chạy tx POS (tách `createOrder` thành service dùng chung: FOR UPDATE → validate tồn → movement −qty → invoice gap-free → audit). **Từ chối** → `CANCELLED`. Tồn chỉ trừ khi xác nhận → spam không đầu độc kho/số hóa đơn.

### 4.5 Ảnh

67/68 SP đã có ảnh R2 → ChatGPT Image chỉ cần: hero banner (1920×1080), OG image (1200×630), placeholder SP thiếu ảnh (1000×1000). Prompt đã cấp trong session; tone khớp `public/noel-foods-ads-product-template.png`.

## 5. Risks

| Risk | Severity | Mitigation |
|---|---|---|
| Xác nhận đơn web fail vì tồn = 0 (66/68 SP) | **Cao** | Admin nhập tồn trước khi xác nhận; UI báo rõ "tồn không đủ" |
| Spam đơn public | Cao | Turnstile + rate-limit IP + xác nhận thủ công + cap qty |
| Client sửa giá | Cao | Server luôn tính lại từ `salePrice` DB |
| Bán SP hết hàng (hiển thị theo `active`) | Trung | Bước xác nhận thủ công + gọi khách trước khi giao |
| Ảnh R2 chưa public | Trung | Verify public bucket/custom domain; nếu private → proxy qua CRM |
| DNS switch Vercel → CF | Trung | Deploy + verify `*.pages.dev` trước, đổi DNS cuối, giữ redirect `/manage/*` |
| Build fail khi CRM sập | Thấp | Retry; commit JSON snapshot fallback |

## 6. Success criteria

- Landing live trên CF Pages, `noelfoods.store` + `www` trỏ đúng, redirect `/manage/*` còn hoạt động
- Lighthouse SEO ≥ 95, HTML tĩnh chứa giá + JSON-LD (view-source thấy được)
- Đặt đơn từ landing → đơn `status:NEW, source:WEB` hiện trong `/don-hang` + Telegram alert
- Xác nhận đơn → trừ tồn + xuất hóa đơn đúng như POS
- POST không kèm Turnstile hợp lệ → reject; giá client bị sửa → server dùng giá DB

## 7. Phases đề xuất (cho plan skill)

| Phase | Nội dung |
|---|---|
| P0 | Migration (`NEW`, `source`, seed user `web`) + tách service confirm dùng chung |
| P1 | API public products + orders (Turnstile, CORS, rate-limit) |
| P2 | Scaffold `landing/` + config site + layout/nav/footer + grid SP + search |
| P3 | Giỏ hàng localStorage + checkout + trang thành công |
| P4 | Trang tĩnh (`/lien-he`, `/gioi-thieu`, `/chinh-sach`) + SEO (metadata, JSON-LD, sitemap, robots, OG) |
| P5 | CRM UI đơn web (filter, xác nhận, từ chối) + Telegram notify |
| P6 | Deploy CF Pages, verify preview, switch DNS, xóa Vercel, submit sitemap |

## 8. Dependencies

- Thông tin shop: hotline, địa chỉ, Zalo, FB, giờ mở cửa
- Cloudflare account access (Pages project + DNS + Turnstile keys)
- Verify R2 public URL
- Nhập tồn kho trước khi bán thật
- (Optional) dọn danh mục `Không xác định` 52 SP để bật filter
