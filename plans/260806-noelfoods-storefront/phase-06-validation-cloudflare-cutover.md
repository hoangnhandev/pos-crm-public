---
phase: "06"
title: "Validation, Cloudflare & DNS Cutover"
status: code-complete-awaiting-live-infra
priority: P1
effort: "3h"
dependencies: ["phase-02", "phase-03", "phase-04", "phase-05"]
---

# Phase 06 — Validation, Cloudflare Pages & DNS Cutover

## Context

- Current: `noelfoods.store` + `www` → Vercel (landing placeholder)
- Target: `noelfoods.store` + `www` → Cloudflare Pages (new storefront)
- CRM: `manage.noelfoods.store` → Dokku VPS (unchanged)
- Landing must redirect `/manage/*` to `manage.noelfoods.store`

## Overview

Deploy landing to Cloudflare Pages, validate full flow on preview URL, perform DNS cutover, verify redirects, CSP headers (including exact R2 and Turnstile origins), and maintain rollback capability.

## Key Insights

- CSP must allow: exact R2 image origin (e.g., `https://pub-XXXXX.r2.dev` or custom domain), Turnstile `script-src`, `frame-src`, `connect-src` (all `https://challenges.cloudflare.com`). Confirm on preview before cutover.
- X-Robots-Tag path rules in `_headers` as defense-in-depth for noindex (supplement Server Component layout metadata in Phase 04).
- `/manage/*` redirect preserved via `_redirects`.
- CORS on CRM: production domain added. Preview domain temporarily during validation.
- DNS rollback + 7-day soak documented. Vercel preserved.
- **Operational proxy trust**: document that CRM origin firewall must restrict to Cloudflare IPs (or Authenticated Origin Pull) for `CF-Connecting-IP` to be trusted.

## Files

| Action | Path | Purpose |
|--------|------|---------|
| Create | `landing/public/_redirects` | CF Pages redirects (/manage/*) |
| Create | `landing/public/_headers` | Security headers: CSP, XFO, XCTO, X-Robots-Tag |
| Modify | CRM `.env` (production) | PUBLIC_ALLOWED_ORIGINS, TURNSTILE_SECRET |
| Create | `docs/dns-cutover-runbook.md` | Step-by-step DNS switch + rollback |

## Detailed Steps

### Security Headers (`landing/public/_headers`)

```
/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: geolocation=(), microphone=(), camera=()
  Content-Security-Policy: default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://pub-EXACT.r2.dev; connect-src 'self' https://manage.noelfoods.store https://challenges.cloudflare.com; font-src 'self'; frame-src https://challenges.cloudflare.com; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'

/gio-hang/*
  X-Robots-Tag: noindex, nofollow

/dat-hang/*
  X-Robots-Tag: noindex, nofollow
```

**CSP notes**:
- `img-src`: exact R2 public bucket origin (replace `pub-EXACT.r2.dev` with actual at deploy time)
- `script-src`: Turnstile script source `https://challenges.cloudflare.com`
- `frame-src`: Turnstile iframe `https://challenges.cloudflare.com`
- `connect-src`: Turnstile verification + CRM API `https://manage.noelfoods.store`
- **Must be confirmed working on preview** before DNS cutover (Turnstile renders, images load, API calls succeed)

### Redirects (`landing/public/_redirects`)

```
/manage/*  https://manage.noelfoods.store/:splat  301
```

### Pre-Deployment Checklist

1. **Release readiness**
   - Required: real `config/site.ts` contact info; production Turnstile keys; brand assets present (placeholder only if owner accepts)
   - Recommended/waivable: fix/deactivate the 1 image-less product; clean categories or hide filter; import stock for products staff intends to confirm
   - Do **not** block deploy solely because active products have stock=0: catalog intentionally lists by `active`; confirmation remains the hard stock gate

2. **CF Pages project setup**
   - Build: `bun run build`, output `out/`, root `landing/`
   - Env: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`
   - **CI**: `bun install --frozen-lockfile` (exact deps, no drift)

3. **CSP validation on preview**
   - [ ] Turnstile widget renders correctly (script + iframe)
   - [ ] Product images from R2 load without CSP violation
   - [ ] API fetch to manage.noelfoods.store succeeds
   - [ ] Browser console: zero CSP errors on all pages
   - [ ] Test with ad-blocker: Turnstile fallback message shown

4. **Full E2E validation on preview**
   - [ ] Homepage loads with products
   - [ ] /san-pham: grid, search, filter work
   - [ ] Add to cart → /gio-hang shows items
   - [ ] Checkout: Turnstile renders, form validates
   - [ ] Submit order → success page (sessionStorage) with order code
   - [ ] Same requestId retry → same orderCode returned
   - [ ] CRM /don-hang: NEW+WEB order visible
   - [ ] Confirm → stock deducted, invoice created
   - [ ] Reject → CANCELLED
   - [ ] /lien-he, /gioi-thieu, /chinh-sach render
   - [ ] /manage/anything → redirect works
   - [ ] Lighthouse: Performance ≥ 90, SEO ≥ 95, Accessibility ≥ 90
   - [ ] view-source: JSON-LD, prices in HTML
   - [ ] sitemap.xml valid
   - [ ] **noindex meta tag** in /gio-hang and /dat-hang HTML
   - [ ] **X-Robots-Tag** header present on /gio-hang/* and /dat-hang/* responses

5. **DNS cutover**
   - Document current DNS records (rollback reference)
   - Add custom domains to CF Pages
   - Update CRM: `PUBLIC_ALLOWED_ORIGINS=https://noelfoods.store,https://www.noelfoods.store`
   - Restart CRM (`dokku ps:restart`)
   - Wait propagation (< 5 min CF)

6. **Post-cutover verification**
   - [ ] `curl -I https://noelfoods.store` → 200, CF headers, CSP present
   - [ ] `curl -I https://www.noelfoods.store` → 200 or 301→apex
   - [ ] `curl -I https://noelfoods.store/manage/test` → 301 to manage
   - [ ] `curl -I https://noelfoods.store/gio-hang/` → X-Robots-Tag: noindex
   - [ ] CRM /health → 200
   - [ ] Submit test order from production → appears in CRM
   - [ ] Google Search Console: submit sitemap

7. **Operational proxy trust documentation**
   - Document in deploy runbook:
     - CRM origin must be firewalled to Cloudflare IP ranges only (or use Authenticated Origin Pull)
     - `CF-Connecting-IP` is trusted only when origin cannot be reached directly
     - If non-CF proxy added later: re-evaluate IP extraction logic

8. **Rollback plan**
   - Remove custom domains from CF Pages
   - Revert DNS to Vercel
   - Revert CRM CORS env
   - Time: < 5 min DNS + < 5 min propagation

9. **Soak period (7 days)**
   - Monitor: orders, error logs, SEO rankings
   - After soak: remove preview origin from CORS; optionally delete Vercel

### CORS Preview Policy

- Temporarily add **specific** preview URL to `PUBLIC_ALLOWED_ORIGINS`
- **NEVER** wildcard `*.pages.dev`
- Remove after cutover confirmed

## Todo List

- [x] Write `_headers` with CSP (exact R2 origin + Turnstile domains) + X-Robots-Tag paths
- [x] Write `_redirects` (/manage/*)
- [ ] Create CF Pages project with correct build config (requires live Cloudflare account access — not available in this environment)
- [ ] Validate CSP on preview (Turnstile + images + API — zero console errors) (requires live CF Pages preview URL)
- [ ] Deploy to preview, run full E2E validation (requires live CF Pages deployment)
- [ ] Run Lighthouse audit (requires live deployed URL)
- [ ] Document current DNS records (requires access to actual DNS registrar for noelfoods.store)
- [ ] Add production domains to CF Pages (requires live Cloudflare account access)
- [ ] Update CRM env vars (CORS + Turnstile) (requires live Dokku production server access)
- [x] Document proxy trust/origin firewall in deploy runbook
- [ ] Verify DNS propagation (requires live DNS cutover to have occurred)
- [ ] Post-cutover smoke tests (requires live production domain)
- [ ] Submit sitemap to Google Search Console (requires live production domain + GSC account access)
- [ ] Monitor 7 days (requires live production deployment)
- [ ] Remove preview origin from CORS allowlist (requires live production CORS config)

## Tests / Validation

| Test Case | Expected |
|-----------|----------|
| `noelfoods.store` resolves to CF Pages | 200 with CF headers |
| `www` works | 200 or redirect to apex |
| `/manage/orders` redirects | 301 to `manage.noelfoods.store/orders` |
| CRM rejects old Vercel origin | 403 CORS |
| CRM accepts new domain | 200 with CORS headers |
| Order from production landing | NEW+WEB in CRM |
| Rollback: revert DNS | Vercel serves within 5 min |
| CF build fails | Previous deployment stays live |
| CRM down | Landing serves static (last build) |
| **CSP: Turnstile script loads** | No violation in console |
| **CSP: R2 images load** | No img-src violation |
| **CSP: API fetch succeeds** | No connect-src violation |
| **X-Robots-Tag on /gio-hang/** | Header present in response |
| **X-Robots-Tag on /dat-hang/** | Header present in response |
| **Noindex meta in HTML** | Both /gio-hang and /dat-hang have `<meta>` |
| **SEO: static HTML has prices + JSON-LD** | view-source verifiable |
| **Frozen lockfile in CI** | `bun install --frozen-lockfile` exits 0 |
| **Stock=0 products visible in grid** | Active products show regardless |
| **CORS error responses carry headers** | 4xx from valid origin has Access-Control-Allow-Origin |
| **OPTIONS on /api/public/orders** | 204 + CORS from valid origin |

## Success Criteria

- [ ] `noelfoods.store` + `www` serve new landing from CF Pages
- [ ] `/manage/*` redirects correctly
- [ ] Full order flow works E2E on production domain
- [ ] CSP allows exact R2 + Turnstile; no browser CSP errors
- [ ] X-Robots-Tag defense-in-depth on cart/checkout paths
- [ ] Lighthouse SEO ≥ 95
- [ ] No CRM regression
- [ ] Rollback documented and tested
- [ ] Proxy trust/origin firewall documented in runbook
- [ ] Vercel preserved during soak

## Risks

| Risk | Impact | Mitigation |
|------|--------|-----------|
| DNS propagation delay | Users see old site | CF fast (< 5 min); acceptable |
| CF build broken | Landing offline | Previous deploy stays; fix and re-push |
| Google de-indexes during switch | SEO drop | Same domain+content; canonical preserved; sitemap submitted |
| CORS typo | Orders fail | Test immediately; rollback if broken |
| CSP too restrictive | Turnstile/images break | Validate on preview first; iterate |
| R2 origin changes | Images break | Document exact origin; update CSP if bucket changes |

## Security

- CSP enforces: Turnstile (script/frame/connect), exact R2 (img), CRM API (connect), self (default)
- X-Robots-Tag + meta noindex: defense-in-depth for cart/checkout
- No secrets in landing (public keys only)
- CORS: exact origins, no wildcard
- `/manage/*` redirect preserves CRM access pattern
- Origin firewall requirement documented for IP trust

## Next Steps

After cutover + soak:
- Monitor search rankings
- Consider /san-pham/[slug] for long-tail SEO (future)
- Automate CF rebuild on product changes (webhook)
