---
phase: "02"
title: "Next.js 16 Storefront Foundation & Catalog"
status: completed
priority: P1
effort: "4h"
dependencies: ["phase-01"]
---

# Phase 02 — Next.js 16 Storefront Foundation & Catalog

## Context

- Locked: Next.js 16.x (latest stable at implementation time), React 19, Tailwind 4, shadcn/ui
- `output: 'export'` — static HTML, no SSR/ISR/middleware/Server Actions
- Cloudflare Pages: build root `landing/`, output dir `out/`
- CRM public API at `manage.noelfoods.store/api/public/products`

## Overview

Scaffold the `landing/` subproject from scratch with proper config, build a shared layout (nav/footer), and implement the product catalog page (`/san-pham`) plus homepage hero with featured products.

## Key Insights

- `output: 'export'` means: no `next/image` optimization (use `<img>` with unoptimized), no Route Handlers, no middleware, no Server Actions.
- Products fetched at build-time → static HTML with prices. Client-side refresh on mount for freshness (progressive enhancement).
- **Build-time fetch failure behavior**: bounded retry (3 attempts, 2s backoff). If fetch fails OR returns empty array unexpectedly → **throw error** → build fails → CF Pages retains previous deployment (safe). Never deploy empty grid.
- **Runtime refresh failure**: keep static products displayed. Never blank the grid.
- Contact info centralized in `landing/config/site.ts`.
- **Dependencies**: `bun add --exact` for ALL packages. No caret/open range. Latest stable Next 16.x/React 19/Tailwind 4 resolved at implementation time. Lockfile committed. CI uses `bun install --frozen-lockfile`.
- **Catalog displays all active products (including stock=0)**: stock gate is at confirmation, not display.

## Architecture / Data Flow

```
Build time:
  next build → fetch(CRM /api/public/products)
    → retry up to 3 times on failure (2s backoff)
    → if fails/empty after retries → throw → BUILD FAILS → CF keeps previous deploy
    → render static HTML with product grid
  Output: landing/out/ (static files for CF Pages)

Runtime (browser):
  Page loads with static products (SEO-friendly HTML)
  → useEffect fetch /api/public/products
  → On success: update grid with fresh data
  → On failure: keep static products displayed (no blank grid)
  → User sees fresh data within seconds, stale HTML cached by CF edge
```

## Files

| Action | Path | Purpose |
|--------|------|---------|
| Create | `landing/package.json` | Next 16.x, React 19, Tailwind 4, shadcn/ui — exact versions |
| Create | `landing/next.config.ts` | `output: 'export'`, env vars |
| Create | `landing/tsconfig.json` | Strict TS, path aliases |
| Create if required | `landing/tailwind.config.ts` | Optional compatibility config only if shadcn/plugin needs it; prefer Tailwind 4 CSS-first config |
| Create | `landing/postcss.config.mjs` | PostCSS for Tailwind |
| Create | `landing/components.json` | shadcn/ui config |
| Create | `landing/config/site.ts` | Shop contact info + metadata constants |
| Create | `landing/lib/api.ts` | Fetch wrapper with retry + fail-build logic |
| Create | `landing/lib/types.ts` | `PublicProduct` type (mirror CRM DTO) |
| Create | `landing/lib/utils.ts` | `cn()` + `formatVND()` helpers |
| Create | `landing/app/layout.tsx` | Root layout: html/body, fonts, Tailwind globals |
| Create | `landing/app/globals.css` | Tailwind directives + CSS vars |
| Create | `landing/components/navbar.tsx` | Top nav: logo, links, cart icon with count |
| Create | `landing/components/footer.tsx` | Footer: contact info, links, copyright |
| Create | `landing/app/page.tsx` | Homepage: hero, featured products, USPs, CTA |
| Create | `landing/app/san-pham/page.tsx` | Full product grid + client search + category filter |
| Create | `landing/components/product-card.tsx` | Product card: image, name, price, add-to-cart btn |
| Create | `landing/components/product-grid.tsx` | Grid layout with client-side refresh logic |
| Create | `landing/.gitignore` | node_modules, .next, out |

## Detailed Steps

1. **Init `landing/` subproject**
   - Create `package.json` with **exact versions** (no caret): `next`, `react`, `react-dom`, `tailwindcss`, `@tailwindcss/postcss`, `lucide-react`, `clsx`, `tailwind-merge`
   - Use `bun add --exact` for all packages
   - devDeps: `typescript`, `@types/react`, `@types/node`
   - Scripts: `dev`, `build` (`next build`), `typecheck` (`tsc --noEmit`)
   - Lockfile (`bun.lock`) committed. CI: `bun install --frozen-lockfile`

2. **Configure Next.js** (`landing/next.config.ts`)
   - `output: 'export'`
   - `images: { unoptimized: true }`
   - `env: { NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL }`
   - `trailingSlash: false`

3. **Configure shadcn/ui**
   - `bunx shadcn@latest init` OR manual `components.json`
   - Add Button, Input, Badge, Card components as needed

4. **Site config** (`landing/config/site.ts`)
   - Centralized shop info: name, url, description, hotline, zalo, facebook, address, hours, logo
   - Placeholder values until user provides real data

5. **API fetch wrapper** (`landing/lib/api.ts`)
   ```ts
   // Build-time: retry with fail-on-empty
   export async function getProductsBuild(): Promise<PublicProduct[]> {
     const MAX_RETRIES = 3;
     const BACKOFF_MS = 2000;
     let lastError: Error | null = null;

     for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
       try {
         const res = await fetch(`${API_URL}/api/public/products`);
         if (!res.ok) throw new Error(`API ${res.status}`);
         const data = await res.json();
         if (!Array.isArray(data) || data.length === 0) {
           throw new Error('Empty product list — refusing to build empty grid');
         }
         return data;
       } catch (e) {
         lastError = e as Error;
         if (attempt < MAX_RETRIES - 1) await sleep(BACKOFF_MS * (attempt + 1));
       }
     }
     // BUILD FAILS — CF Pages retains previous deployment
     throw new Error(`Build-time product fetch failed after ${MAX_RETRIES} retries: ${lastError?.message}`);
   }

   // Runtime: graceful failure (keep existing products)
   export async function getProductsClient(): Promise<PublicProduct[] | null> {
     try {
       const res = await fetch(`${API_URL}/api/public/products`);
       if (!res.ok) return null;
       return await res.json();
     } catch { return null; }
   }
   ```

6. **Root layout** — standard Next.js App Router layout with `<html lang="vi">`, fonts, Tailwind globals, navbar, footer.

7. **Homepage** (`/`)
   - Hero section, featured products (first 8), USP cards, contact CTA

8. **Product catalog** (`/san-pham`)
   - Build-time: `getProductsBuild()` → static HTML grid (throws on failure)
   - Client-side: `useEffect` → `getProductsClient()` → update state only if data returned
   - Search: client-side filter by name
   - Category filter: pills/buttons
   - Grid: responsive 2/3/4 col
   - Product card: image (R2 URL, fallback placeholder), name, unit, price, "Thêm vào giỏ" button
   - **Displays all active products including stock=0** (stock gate at confirmation)

9. **Cart count in navbar** — read from localStorage cart, show badge count.

## Todo List

- [x] Create `landing/package.json` with exact versions + `bun add --exact`
- [x] Configure `next.config.ts` with static export
- [x] Set up Tailwind 4 + shadcn/ui
- [x] Create `config/site.ts` with placeholders
- [x] Create API fetch wrapper with retry + fail-build + graceful-runtime
- [x] Build root layout + navbar + footer
- [x] Implement homepage with hero + featured products
- [x] Implement `/san-pham` product grid with search + filter
- [x] Create `ProductCard` component with add-to-cart button
- [x] Verify `bun run build` in `landing/` produces `out/` with static HTML
- [x] Verify product prices visible in static HTML source
- [x] Verify build FAILS if API unreachable (mock test)
- [x] Commit `bun.lock` lockfile

## Tests / Validation

| Test | Method |
|------|--------|
| Static HTML contains product names + prices | `grep` in `out/san-pham.html` |
| Build succeeds with `output: 'export'` | `cd landing && bun run build` exit 0 |
| **Build FAILS if API returns empty** | Mock empty response → build exits non-zero |
| **Build FAILS if API unreachable** | No server → build exits non-zero (after 3 retries) |
| **Runtime fetch failure → static products remain** | Disconnect API after load → grid still shows products |
| Client refresh updates products | Change price in CRM → reload → observe update |
| Search filters products client-side | Type name → grid filters |
| Responsive layout | Devtools breakpoints |
| No `costPrice` or stock in HTML source | `grep costPrice out/` returns nothing |
| Fallback for products without images | Placeholder shown |
| **Package versions are exact** (no `^`) | `grep '"\\^"' landing/package.json` returns nothing |
| **Products with stock=0 displayed** | Active product, no stock → shows in grid |

## Success Criteria

- [x] `landing/` builds independently (`bun run build` → `out/` directory)
- [x] Static HTML contains product data (SEO-crawlable)
- [x] Client-side refresh works (progressive enhancement)
- [x] Product grid is responsive, searchable, filterable
- [x] No sensitive data (costPrice, stock) in output
- [x] Build FAILS on API failure/empty (CF retains previous deploy)
- [x] Runtime fetch failure keeps static products visible
- [x] All dependencies pinned to exact versions; lockfile committed
- [x] All active products shown (stock=0 included)

## Risks

| Risk | Mitigation |
|------|-----------|
| shadcn/ui not compatible with Next 16 + Tailwind 4 | Fallback: manual component copies from shadcn source |
| CRM down during build → build fails | Intentional: CF retains previous deployment. Fix CRM and rebuild. |
| R2 images not publicly accessible | Verify in Phase 01; if private, proxy or use signed URLs |
| Package version drift across machines | Exact versions + lockfile + frozen install in CI |

## Security

- No secrets in `landing/` — only `NEXT_PUBLIC_*` env vars (site key, API URL)
- Static output has no server-side execution surface
- Client fetch respects CORS (browser-enforced)
- No PII stored in landing/localStorage (product data only in cart)

## Next Steps

→ Phase 03: cart (localStorage) + checkout form + order submission with requestId
→ Phase 04: content pages + SEO metadata + image assets
