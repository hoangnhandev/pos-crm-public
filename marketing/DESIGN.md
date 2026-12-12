---
name: Withly POS Landing
colors:
  background: "#F7F6F2"
  surface: "#FFFFFF"
  surface-2: "#EFEEE8"
  line: "#E2E0D8"
  line-strong: "#CFCCC2"
  on-background: "#12201C"
  ink-2: "#2B3833"
  muted: "#55625D"
  primary: "#0E6B5C"
  primary-hover: "#0B5A4D"
  primary-press: "#094A40"
  primary-tint: "#E2EFEA"
  on-primary: "#FFFFFF"
  dark: "#0F1D19"
  dark-2: "#172823"
  dark-line: "#2A3B35"
  on-dark: "#F2F1EC"
  on-dark-muted: "#AAB7B1"
  primary-on-dark: "#7FD1BC"
typography:
  display:
    fontFamily: Be Vietnam Pro
    fontSize: 50px
    fontWeight: "700"
    lineHeight: 1.1
    letterSpacing: -0.03em
  headline-lg:
    fontFamily: Be Vietnam Pro
    fontSize: 46px
    fontWeight: "700"
    lineHeight: 1.12
    letterSpacing: -0.02em
  statement:
    fontFamily: Be Vietnam Pro
    fontSize: 60px
    fontWeight: "700"
    lineHeight: 1.15
    letterSpacing: -0.03em
  price:
    fontFamily: Be Vietnam Pro
    fontSize: 80px
    fontWeight: "700"
    lineHeight: 1
    letterSpacing: -0.035em
  title-lg:
    fontFamily: Be Vietnam Pro
    fontSize: 24px
    fontWeight: "700"
    lineHeight: 1.3
  title-md:
    fontFamily: Be Vietnam Pro
    fontSize: 20px
    fontWeight: "700"
    lineHeight: 1.35
  title-sm:
    fontFamily: Be Vietnam Pro
    fontSize: 18px
    fontWeight: "700"
    lineHeight: 1.35
  caption:
    fontFamily: Be Vietnam Pro
    fontSize: 14px
    fontWeight: "600"
    lineHeight: 1.4
  lead:
    fontFamily: Be Vietnam Pro
    fontSize: 20px
    fontWeight: "400"
    lineHeight: 1.6
  body-md:
    fontFamily: Be Vietnam Pro
    fontSize: 17px
    fontWeight: "400"
    lineHeight: 1.6
  body-sm:
    fontFamily: Be Vietnam Pro
    fontSize: 15px
    fontWeight: "400"
    lineHeight: 1.55
  label-md:
    fontFamily: Be Vietnam Pro
    fontSize: 16px
    fontWeight: "600"
    lineHeight: 1
  label-sm:
    fontFamily: Be Vietnam Pro
    fontSize: 13px
    fontWeight: "400"
    lineHeight: 1.4
rounded:
  sm: 8px
  md: 12px
  lg: 20px
  full: 9999px
spacing:
  s1: 4px
  s2: 8px
  s3: 12px
  s4: 16px
  s5: 24px
  s6: 32px
  s7: 48px
  s8: 64px
  s9: 96px
  s10: 128px
  wrap: 1240px
  gutter: 48px
  nav-height: 68px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    height: 48px
    padding: 22px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-ghost:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-background}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    height: 48px
    padding: 22px
  tab-module:
    backgroundColor: transparent
    textColor: "{colors.on-background}"
    rounded: "{rounded.md}"
    padding: 14px
  tab-module-selected:
    backgroundColor: "{colors.primary-tint}"
    textColor: "{colors.on-background}"
  gain-box:
    backgroundColor: "{colors.primary-tint}"
    textColor: "{colors.on-background}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
    padding: 20px
  card-demo:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-background}"
    rounded: "{rounded.lg}"
    padding: 28px
  card-price:
    backgroundColor: "{colors.dark-2}"
    textColor: "{colors.on-dark}"
    rounded: "{rounded.lg}"
    padding: 44px
  panel-visual:
    backgroundColor: "{colors.surface-2}"
    rounded: "{rounded.lg}"
    padding: 32px
  footer:
    backgroundColor: "{colors.dark}"
    textColor: "{colors.on-dark-muted}"
---

# Withly POS — landing page design system

Pixel reference: `mockup/index.html` (served from `/workspace/pos-crm-landing/`, open `http://127.0.0.1:<port>/mockup/index.html`).
Screens: `shots/1440-*.png`, `shots/1024-*.png`, `shots/390-*.png`. Assets: `assets/`.
Target URL: https://pos-crm.withly.org/ (Cloudflare Pages). Language: Vietnamese only (`lang="vi"`).

## Overview

**Kind:** software sold as a done-for-you service to local shop owners (cửa hàng, kho sỉ/lẻ, đại lý) in Vietnam.
**What is sold:** one all-in package, website đặt hàng + POS/kho/công nợ/sổ quỹ, 4.900.000 VNĐ one-time.
**Main action:** try the live demo (admin, one-tap login). **Second action:** message the seller on Zalo.
**Buyer:** owner of a small shop or distributor (food, F&B ingredients, consumer goods, cosmetics, supplies, specialties, grocery), reading on a phone from a Zalo/Facebook ad, often later on a laptop.

**Direction: "the shop's ledger, made clean."** Warm paper ground, deep green-black ink and the product's own teal. The page sells by *showing the real product*: every visual is a real screenshot of the two live demos, in device frames. No stock photos, no illustrations, no gradients, no glass. It should read like a confident local software studio, not a startup template.

**Voice:** the seller speaks in first person singular — **"tôi"** (never "chúng tôi"); the reader is **"bạn"**. Plain, concrete, shop-floor words (đơn, kho, nợ, lãi). Every number on the page comes from the quote PDF.

Why this palette: it is the Withly POS app's own brand teal (#0E6B5C ≈ the admin/storefront primary), so the landing, the demos and the client's future system read as one product. Teal-green also carries "money/ledger/trust" in Vietnamese retail without the cliché of red/gold. Violet/indigo (the generic SaaS default from ui-ux-pro-max) was rejected on purpose.

## Colors

One accent only: **primary #0E6B5C**. Everything else is neutral.

| Token | Hex | Use |
|---|---|---|
| background | #F7F6F2 | page ground (warm paper) |
| surface | #FFFFFF | module + process sections, cards, ghost buttons |
| surface-2 | #EFEEE8 | screenshot stages (behind device frames), tab hover |
| line / line-strong | #E2E0D8 / #CFCCC2 | dividers / ghost-button border |
| on-background (ink) | #12201C | headings, strong text |
| ink-2 | #2B3833 | body text |
| muted | #55625D | secondary text, "before" column, captions of UI |
| primary | #0E6B5C | primary buttons, ticks, selected tab icon, focus ring, statement underline |
| primary-hover / press | #0B5A4D / #094A40 | button states |
| primary-tint | #E2EFEA | selected tab, "gain" box, status pill |
| dark / dark-2 / dark-line | #0F1D19 / #172823 / #2A3B35 | pricing band, price card, footer |
| on-dark / on-dark-muted | #F2F1EC / #AAB7B1 | text on dark |
| primary-on-dark | #7FD1BC | ticks, "Thanh toán 1 lần" and focus ring on dark |

Measured contrast (WCAG): ink/bg 15.6, muted/bg 5.9, muted/surface-2 5.5, white/primary 6.4, primary/bg 5.9, primary/tint 5.4, on-dark/dark 15.3, on-dark-muted/dark-2 7.4, primary-on-dark/dark-2 8.6. All ≥ AA 4.5:1.
Status colours (orange debt, red stock) appear only *inside* screenshots, never in page chrome.
Text selection: primary background, white text. Focus ring: 2px primary, 3px offset (primary-on-dark on dark grounds).

## Typography

**Be Vietnam Pro** (OFL) for everything — designed for Vietnamese diacritics, so stacked marks (ầ, ẩ, ữ, ộ) never collide. Weights 400 / 500 / 600 / 700. Self-host woff2, subsets **vietnamese + latin** (+ latin-ext), `font-display: swap`, preload 400 and 700 vietnamese files.

| Role | Size (CSS) | Weight | LH | Tracking |
|---|---|---|---|---|
| Display h1 | `clamp(2.125rem, 1.2rem + 2.4vw, 3.125rem)` → 34px @390, 50px @1440 | 700 | 1.10 | −0.03em |
| H2 | `clamp(1.875rem, 1.35rem + 1.8vw, 2.875rem)` → 30 / 46px | 700 | 1.12 | −0.02em |
| Statement (close) | `clamp(2rem, 1.2rem + 3vw, 3.75rem)` → 32 / 60px | 700 | 1.15 | −0.03em |
| Price numeral | `clamp(3rem, 2rem + 4vw, 5rem)` → 48 / 80px | 700 | 1 | −0.035em, tabular |
| H3 panel / card | 24px / 20px | 700 | 1.3 | −0.02em |
| Title-sm (facts value, step/side titles, price label) | 18px | 700 | 1.35 | −0.01em |
| Caption (Telegram card title, "Đã gồm", footer headings) | 14px | 600 | 1.4 | 0 |
| Lead | `clamp(1.0625rem, 1rem + .3vw, 1.25rem)` | 400 | 1.6 | 0 |
| Body | 17px | 400 | 1.6 | 0 |
| Small / list | 15px | 400 | 1.55 | 0 |
| XS (labels, URLs) | 13px | 400 | 1.4 | 0 |
| Buttons | 16px (lg 17px, sm 15px) | 600 | 1 | 0 |

Rules: `text-wrap: balance` on headings, `pretty` on paragraphs; body measure ≤ 68ch; all prices and counts `font-variant-numeric: tabular-nums`. No eyebrows/kickers above headings. No ALL CAPS. No gradient text. Use `…` and curly quotes “ ”. Brand names and domains get `translate="no"`.

## Layout

- Container `.wrap`: max content 1240px + gutter `clamp(20px, 4vw, 48px)` both sides → equal left/right edges everywhere. Nothing bleeds on one side only.
- Section rhythm: padding-block `clamp(72px, 9vw, 128px)`; close section `clamp(96px, 12vw, 168px)`. Ground alternates bg → surface → bg → surface → **dark** → bg → bg → dark footer.
- Section head: H2 + one sub paragraph, max-width 760px, margin-bottom `clamp(40px, 5vw, 64px)`.
- Sticky header 68px (60px ≤600px); `scroll-padding-top: nav + 16px` so anchors and focus never hide under it.
- Grid gaps: 24px default; hero gap `clamp(32px, 4vw, 64px)`.

### Breakpoints (behaviour, not just widths)

| Width | Behaviour |
|---|---|
| ≥1181 (ref 1440) | Full nav links + "Nhắn Zalo" + "Dùng thử demo". Hero split `500px | 1fr`, browser frame with phone overlapping bottom-left. Module explorer: vertical tablist 4fr / panel 8fr. Pricing 6fr/5fr. FAQ 4fr/7fr. |
| 1024–1180 (ref 1024) | Nav links collapse into menu button; both header CTAs stay. Hero stays split `440px | 1fr`; facts become 2+1 rows. |
| 768–1023 | Hero stacks (copy then visual; visual indented 56px so the phone overlaps). Pricing stacks, side blocks 2-up. |
| ≤899 | Tablist hidden; **all 7 module panels render stacked** (each with its own H3, divider between) — no tabs on touch. Demo cards stack. Steps become a vertical timeline. FAQ single column. |
| ≤767 | Header CTAs hidden, menu button only. |
| ≤600 (ref 390) | Buttons full width. Facts 2+1. Pain rows stack (arrow rotates 90°). Phone in hero moves to bottom-right. Footer single column. |

Minimum tap target 44×44 for every link/button outside running text (footer links have 11px vertical padding to reach 44px).

## Components

- **Buttons** — exactly two styles. *Primary*: solid primary, white text, 12px radius, soft teal drop shadow. *Ghost*: white fill, 1px line-strong border, ink text (on dark: transparent fill, dark-line border, on-dark text). Sizes: sm 44px, md 48px, lg 54px. Icon 18px, gap 10px. Labels are verb + object ("Dùng thử trang quản lý", "Nhắn Zalo để chốt triển khai").
- **Header** — wordmark (32px teal rounded-square "W" + "Withly POS"), 5 anchor links, CTAs, menu button (44px). Gets a 1px bottom line once scrolled > 8px.
- **Mobile menu** — full-screen native `<dialog>` (showModal): big 24px links with dividers, two full-width CTAs pinned bottom. Esc closes, click on backdrop closes, Tab loops inside, focus returns to the menu button, `aria-expanded` mirrors state.
- **Device frames** (baked into the WebP assets): *browser* — 14px radius, 40px light bar with 3 dots and URL pill, layered soft shadow; *phone* — 52px radius dark bezel, dynamic island, 40px status area. Assets include transparent shadow padding; the hero cancels it with negative margins (see CSS `.shot-browser`).
- **Facts row** (hero) — 3 cells divided by 1px lines: value 18px/700, label 13px muted. Not cards.
- **Pain → fix list** — ordered list of 6 rows, `before` (muted) → teal arrow → `after` (ink, 500). Hairline dividers. Not cards.
- **Module explorer** — WAI-ARIA tabs (vertical). Tab: 22px icon + title 16/600 + one-line 13px. Selected: primary-tint fill + teal border 25% + teal icon. Panel: screenshot stage (surface-2, 20px radius, image bleeds off the bottom edge) then H3 + tick list (left) + gain box (right).
- **Overlays inside stages** — Telegram notification card (white, 14px radius, shadow-2, real Telegram icon) on module 2; A5 invoice paper on module 3.
- **Demo cards** — the one card style: white, 20px radius, shadow-1; media stage 360px tall (240px mobile) on surface-2; body with H3, one sentence, URL in 13px, button. Whole card is the link.
- **Timeline** — 4 steps, 40px numbered circles (first and last filled = the two payment moments), 2px line connecting; vertical on mobile. Followed by one warranty note box (full 1px border, not a side bar).
- **Price card** — dark-2 on dark band: label, 80px price + "VNĐ", "Thanh toán 1 lần · Không phí ẩn" in primary-on-dark, handover line, "Đã gồm" ticks, full-width primary button. **Side blocks**: "Chi phí duy trì" and "Thanh toán 2 đợt" as definition lists with hairlines.
- **FAQ** — native `<details>/<summary>` accordion, 64px rows, chevron rotates 180°, first item open. Left column sticky with H2 + Zalo button.
- **Close statement** — large type, two `<mark>` phrases get a teal underline that draws in (the page's dealt moment), then 3 contact buttons.
- **Footer** — dark; brand + one line; "Bản demo" links; "Liên hệ" (Zalo / phone / email from config); base row © year + "Về đầu trang".
- **Icons** — Lucide-style 24px stroke 2 (from the kit), always `aria-hidden`. Telegram uses its real logo. **No Zalo logo look-alike** — Zalo actions use `message-circle` + the word "Zalo".

## Motion

Easing tokens: `--ease-out: cubic-bezier(.23,1,.32,1)` (all UI), `--ease-in-out: cubic-bezier(.77,0,.175,1)` (on-screen draw), `--ease-drawer: cubic-bezier(.32,.72,0,1)` (menu). Never `ease-in`, never `transition: all`. Only transform/opacity/background-size/colour.

| Element | Trigger | Animation | Duration / delay |
|---|---|---|---|
| Hero h1 (LCP) | load, once | translateY 10px → 0 (**never starts invisible**) | 700ms ease-out |
| Hero lead / facts / actions | load, once | opacity 0→1 + translateY 14px | 700ms, delays 60 / 120 / 170ms |
| Hero browser frame | load, once | opacity + translateY 20px + scale .985→1 | 900ms, delay 140ms |
| Hero phone | load, once | opacity + translateY 32px | 900ms, delay 320ms |
| Buttons | hover (pointer: fine) | translateY −1px, bg/border colour; arrow icon +3px | 180ms ease-out |
| Buttons | press | scale .97 | 120ms |
| Nav links | hover | 1.5px underline scaleX 0→1 from left | 220ms |
| Demo card | hover | lift −2px + shadow-1→shadow-2; image scale 1.02 inside its frame | 220ms / 400ms |
| Module tab change | click / arrow keys | panel opacity 0→1; stage translateY 8px→0 | 220ms / 320ms |
| FAQ | toggle | chevron rotate 180°; answer fade | 220ms / 200ms |
| Mobile menu | open | opacity + translateY −8px | 260ms ease-drawer |
| **Dealt moment** — close statement | enters view (IO threshold .6), once | teal underline `background-size 0→100%` on 2 phrases, 2nd delayed 300ms | 900ms ease-in-out |
| Header | scroll > 8px | bottom border colour | 220ms |

No scroll-reveal on sections/cards, no parallax, no carousels, no auto-rotating tabs, nothing loops.
`prefers-reduced-motion: reduce` → all animations/transitions ≈0ms, hero shows immediately, underline is drawn, smooth scroll off. Nothing is ever hidden waiting for JS.

## Accessibility (must hold in production)

- Skip link "Bỏ qua, tới nội dung chính" is the first Tab stop, visible on focus.
- One h1; h2 per section; h3 inside; footer column titles are h2 styled small.
- `:focus-visible` ring on every interactive element; sticky header never covers focus (scroll-padding).
- Tabs: `role=tablist/tab/tabpanel`, `aria-selected`, roving tabindex, ←↑→↓ Home End; panels focusable.
- Menu dialog: Esc closes, focus trapped, focus returns, `aria-expanded`/`aria-controls`.
- All images have meaningful Vietnamese `alt`; decorative icons `aria-hidden`.
- Contrast ≥ 4.5:1 (table above). Tap targets ≥ 44px. No horizontal scroll at 320px.
- Lighthouse a11y on the mockup: 100.

## SEO & sharing

- `<title>`: "Withly POS – Web đặt hàng & phần mềm bán hàng, kho, công nợ | 4.900.000đ trọn gói"
- Description: "Website đặt hàng online và phần mềm POS, tồn kho, công nợ, sổ quỹ cho cửa hàng, kho sỉ và đại lý. Trọn gói 4.900.000 VNĐ, bàn giao 3–5 ngày làm việc trên tên miền riêng."
- Canonical `https://pos-crm.withly.org/`, `robots: index, follow, max-image-preview:large`, `og:*` (locale vi_VN), `twitter:card=summary_large_image`, OG image `assets/og-image.jpg` 1200×630 → deploy as `/og-image.jpg`.
- JSON-LD (in mockup head): Organization (contactPoint placeholders), Product + Offer (price "4900000", priceCurrency "VND"), FAQPage (the 9 FAQs, same text as the page).
- Lighthouse SEO on the mockup: 100.

## Content — section by section (exact copy is in `mockup/src/index.src.html`)

1. **Hero** `#top` — H1 "Web đặt hàng & phần mềm bán hàng cho cửa hàng, kho sỉ, đại lý". Lead about 24/7 ordering + one system, "do tôi dựng trên tên miền riêng của cửa hàng". Facts: **4.900.000đ** trọn gói, trả 1 lần · **3–5 ngày** làm việc là bàn giao · **Tên miền riêng**. Buttons: "Dùng thử trang quản lý" → admin login; "Xem web đặt hàng" → storefront. Hint "Demo đăng nhập 1 chạm, không cần mật khẩu." Visual: hero-dashboard (browser) + hero-phone-store (phone).
2. **Pain → fix** `#van-de` — "6 việc đang lấy mất giờ bán hàng của bạn" — 6 rows, each "after" sentence is a PDF benefit.
3. **7 modules** `#tinh-nang` — "7 phân hệ trong một gói, dùng chung một dữ liệu". Each panel: PDF feature bullets + PDF benefit ("gain").
   1 Web đặt hàng online (mod-store phone) · 2 Thông báo & duyệt đơn (mod-orders + Telegram card) · 3 POS & hóa đơn (mod-pos + invoice A5) · 4 Hàng hóa & tồn kho (mod-inventory) · 5 Khách hàng & công nợ (mod-customers) · 6 Sổ quỹ & lãi lỗ (mod-cashbook) · 7 Phân quyền & bảo mật (mod-audit).
4. **Demo** `#demo` — "Bấm thử bản demo trước khi quyết định"; storefront card (demo-store) + admin card (demo-admin-phone) with "Bấm “Trải nghiệm bản demo”… không cần mật khẩu".
5. **Process** `#quy-trinh` — "Từ lúc chốt đến lúc chạy: 3–5 ngày làm việc": Chốt triển khai (đợt 1 50%) → Thiết lập theo thương hiệu (miễn phí) → Nhập liệu ban đầu → Đào tạo & nghiệm thu (đợt 2 50%); note: bảo hành 12 tháng.
6. **Pricing** `#bang-gia` (dark) — "Một gói trọn, giá rõ từ đầu". Card + maintenance + payment (figures below).
7. **FAQ** `#hoi-dap` — "Câu hỏi chủ cửa hàng hay hỏi tôi", 9 Q&A, all answers from the PDF.
8. **Close** `#lien-he` — "Gửi tôi logo và danh sách sản phẩm. 3–5 ngày làm việc sau, cửa hàng của bạn nhận đơn trên tên miền riêng." + Zalo / Gọi / Email.
9. **Footer**.

### Price facts (verified against `bao-gia-pos-crm.pdf`, 23/11/2026)

| Item | Page wording | PDF |
|---|---|---|
| Package | 4.900.000 VNĐ, thanh toán 1 lần, không phí ẩn | "4.900.000 VNĐ · Thanh toán 1 lần • Không phí ẩn" ✔ |
| Handover | 3–5 ngày làm việc, tên miền riêng (ten-cua-hang.com & manage.ten-cua-hang.com) | ✔ |
| Server/DB/Backup | miễn phí 3 tháng đầu từ ngày bàn giao; từ tháng thứ 4: 150.000 VNĐ/tháng (thanh toán theo năm: 1.800.000 VNĐ/năm) | ✔ |
| Domain | khách tự đứng tên hoặc nhờ đăng ký hộ theo giá nhà cung cấp, ~250.000đ – 750.000đ/năm | ✔ |
| Payment | Đợt 1 50% 2.450.000 VNĐ khi chốt + gửi logo/thông tin/sản phẩm; Đợt 2 50% 2.450.000 VNĐ sau nghiệm thu trên tên miền riêng + hoàn tất hướng dẫn | ✔ |
| Included | thiết lập thương hiệu miễn phí, hỗ trợ nhập liệu, đào tạo 1-1, bảo hành 12 tháng + hỗ trợ Zalo/điện thoại | ✔ |
| "10 giây" POS claim | from PDF module 3 benefit | ✔ |
Not used: "Hiệu lực báo giá 30 ngày" (PDF footer) — ask Nhân whether to show it.

## Do / Don't

Do: show the real product on every screen; keep one accent; keep prices verbatim; speak as "tôi"; keep equal edges; keep the dark band for pricing only (+ footer).
Don't: add stock photos or illustrations; add a second accent, gradients, glass, glow; add eyebrows or section numbers (the timeline numbers are the only ones — they carry order); fade sections in on scroll; draw a Zalo logo; invent testimonials, customer counts, ratings or discounts; show any Noel Foods name/domain; show test data (QA orders, "Kiểm thử…") in any screenshot.
