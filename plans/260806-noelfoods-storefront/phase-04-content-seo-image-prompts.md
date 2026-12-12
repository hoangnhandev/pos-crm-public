---
phase: "04"
title: "Content, SEO & Image Prompts"
status: completed
priority: P1
effort: "2h"
dependencies: ["phase-02"]
---

# Phase 04 — Content, SEO & Image Prompts

## Context

- 67/68 products already have R2 images
- Need: hero banner (1920×1080), OG image (1200×630), product placeholder (1000×1000)
- Tone reference: `public/noel-foods-ads-product-template.png` in CRM repo
- Routes needing content: `/lien-he`, `/gioi-thieu`, `/chinh-sach`
- Cart/checkout pages (`/gio-hang`, `/dat-hang`) are `'use client'` — noindex via Server Component layouts

## Overview

Build static content pages, implement full SEO (metadata, JSON-LD, sitemap, robots.txt, OG tags), apply noindex to cart/checkout pages via Server Component layouts, and provide image generation prompts.

## Key Insights — Noindex with Client Components

- `/gio-hang/page.tsx` and `/dat-hang/page.tsx` are `'use client'` directives (required for localStorage/interactivity).
- Next.js `metadata` export does NOT work from client components.
- **Solution**: create **Server Component layouts** at:
  - `landing/app/gio-hang/layout.tsx` — exports `metadata: { robots: 'noindex, nofollow' }`
  - `landing/app/dat-hang/layout.tsx` — exports `metadata: { robots: 'noindex, nofollow' }`
- These are simple Server Component wrappers (`children` pass-through) that exist solely for metadata.
- Pages inside remain `'use client'` — layout handles the `<meta name="robots">` injection.
- **X-Robots-Tag defense-in-depth**: add `_headers` path rules (in Phase 06):
  ```
  /gio-hang/*
    X-Robots-Tag: noindex, nofollow
  /dat-hang/*
    X-Robots-Tag: noindex, nofollow
  ```

## Files

| Action | Path | Purpose |
|--------|------|---------|
| Create | `landing/app/lien-he/page.tsx` | Contact page |
| Create | `landing/app/gioi-thieu/page.tsx` | About page |
| Create | `landing/app/chinh-sach/page.tsx` | Policy page |
| Create | `landing/app/gio-hang/layout.tsx` | **Server Component** — exports robots noindex |
| Create | `landing/app/dat-hang/layout.tsx` | **Server Component** — exports robots noindex (covers /dat-hang/*) |
| Create | `landing/app/sitemap.ts` | Dynamic sitemap |
| Create | `landing/app/robots.ts` | robots.txt |
| Create | `landing/app/manifest.ts` | Web app manifest |
| Modify | `landing/app/layout.tsx` | Global metadata, JSON-LD LocalBusiness |
| Modify | `landing/app/page.tsx` | JSON-LD Organization, homepage metadata |
| Modify | `landing/app/san-pham/page.tsx` | JSON-LD ItemList, product metadata |
| Create | `landing/components/json-ld.tsx` | JSON-LD script injector |
| Create | `landing/public/images/` | Image assets directory |

## Detailed Steps

1. **Noindex layouts for cart/checkout**

   `landing/app/gio-hang/layout.tsx`:
   ```tsx
   import type { Metadata } from 'next';

   export const metadata: Metadata = {
     robots: 'noindex, nofollow',
   };

   export default function CartLayout({ children }: { children: React.ReactNode }) {
     return <>{children}</>;
   }
   ```

   `landing/app/dat-hang/layout.tsx`:
   ```tsx
   import type { Metadata } from 'next';

   export const metadata: Metadata = {
     robots: 'noindex, nofollow',
   };

   export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
     return <>{children}</>;
   }
   ```

   These are Server Components (no `'use client'`). Pages inside remain client.

2. **Contact page** (`/lien-he`) — hotline, Zalo, FB, address, hours from `config/site.ts`. JSON-LD LocalBusiness + ContactPoint.

3. **About page** (`/gioi-thieu`) — shop story placeholder, commitments.

4. **Policy page** (`/chinh-sach`) — shipping, returns, privacy sections.

5. **Sitemap** (`landing/app/sitemap.ts`)
   - Include: `/`, `/san-pham`, `/lien-he`, `/gioi-thieu`, `/chinh-sach`
   - Exclude: `/gio-hang`, `/dat-hang`, `/dat-hang/thanh-cong`

6. **Robots.txt** (`landing/app/robots.ts`)
   - Allow all on public pages
   - Disallow: `/gio-hang`, `/dat-hang`
   - Sitemap: `https://noelfoods.store/sitemap.xml`

7. **JSON-LD** — generic component, LocalBusiness in layout, ItemList on /san-pham.

8. **Global metadata** — `metadataBase`, OG defaults, viewport, themeColor.

9. **Image prompts** — hero banner, OG image, product placeholder (specs below).

## ChatGPT Image Generation Prompts

### Hero Banner (1920×1080)
```
Create a professional hero banner for a Vietnamese frozen food delivery store "NoelFoods".
1920x1080px. Clean, modern, appetizing. Warm orange accent (#ea580c).
Premium frozen food (seafood, meat, vegetables) on clean white surface with frost crystals.
Clear left area for text overlay. No text in image. JPG high quality.
```
**Path:** `landing/public/images/hero-banner.jpg`

### OG Image (1200×630)
```
Open Graph image for "NoelFoods" frozen food store. 1200x630px.
Orange accent (#ea580c) on white. "NoelFoods" text centered, subtitle "Thực phẩm đông lạnh chất lượng".
3-4 food products around text. Snowflake/frost elements. Legible at thumbnail size. JPG.
```
**Path:** `landing/public/images/og-default.jpg`

### Product Placeholder (1000×1000)
```
Placeholder for food product without photo. 1000x1000px square.
Light gray (#f8fafc) background. Centered food icon outline (#94a3b8).
Text "Ảnh đang cập nhật" below icon. Orange corner accent (#ea580c). PNG.
```
**Path:** `landing/public/images/product-placeholder.png`

## Todo List

- [x] Create `landing/app/gio-hang/layout.tsx` (Server Component, robots noindex)
- [x] Create `landing/app/dat-hang/layout.tsx` (Server Component, robots noindex)
- [x] Create /lien-he with contact info from site.ts
- [x] Create /gioi-thieu with placeholder story
- [x] Create /chinh-sach with policy sections
- [x] Implement sitemap.ts (excludes cart/checkout)
- [x] Implement robots.ts (disallows cart/checkout)
- [x] Create JsonLd component
- [x] Add JSON-LD LocalBusiness to layout
- [x] Add JSON-LD ItemList to /san-pham
- [x] Add OG metadata to all pages
- [x] Generate image assets (SVG placeholders done; real JPG/PNG blocked on sandbox python3-venv — prompts documented in landing/public/images/README.md, non-blocking per risk table)
- [x] Verify static HTML contains JSON-LD
- [x] `bun run build` succeeds

## Tests / Validation

| Test | Method |
|------|--------|
| **`<meta name="robots" content="noindex">` in /gio-hang HTML** | `grep 'noindex' out/gio-hang.html` — MUST exist |
| **`<meta name="robots" content="noindex">` in /dat-hang HTML** | `grep 'noindex' out/dat-hang.html` — MUST exist |
| **`<meta name="robots" content="noindex">` in /dat-hang/thanh-cong HTML** | Covered by /dat-hang layout |
| **No noindex on /san-pham** | `grep 'noindex' out/san-pham.html` returns nothing |
| JSON-LD valid | Google Rich Results Test |
| sitemap.xml excludes /gio-hang | Check `out/sitemap.xml` |
| robots.txt has Disallow /gio-hang | Check `out/robots.txt` |
| OG tags in HTML | `grep 'og:image' out/index.html` |
| Static HTML has product prices | `grep '₫' out/san-pham.html` |
| **Static HTML contains structured data** | view-source shows `application/ld+json` |
| Contact page uses site.ts values | Change config → rebuild → verify |

## Success Criteria

- [x] Cart/checkout pages have `<meta name="robots" content="noindex, nofollow">` via Server Component layouts
- [x] All content pages render with Vietnamese content
- [ ] Lighthouse SEO ≥ 95 (not measured — no Lighthouse tooling in this sandbox; structural SEO elements all verified present)
- [x] JSON-LD LocalBusiness + ItemList present and valid
- [x] Sitemap includes public pages, excludes cart/checkout
- [x] OG images specified (meta tags present; actual JPG asset pending — see Operational Readiness)
- [x] No hardcoded contact info outside `config/site.ts`

## Risks

| Risk | Mitigation |
|------|-----------|
| Next.js metadata from layout doesn't propagate to child client pages | Verify with static export; App Router should merge metadata from layouts |
| JSON-LD errors | Validate before deploy |
| Placeholder content stays | TODO comments + Phase 06 gate |

## Security

- No dynamic content or user input on these pages
- JSON-LD from static config only
- Noindex prevents cart/checkout from appearing in search (privacy protection)

## Next Steps

→ Phase 06: X-Robots-Tag in `_headers`, CSP confirmed, final SEO audit
