---
title: "NoelFoods Public Storefront + Web Order Integration"
description: "Static Next.js 16 storefront on Cloudflare Pages, public API for products/orders, CRM web-order workflow"
status: code-complete-awaiting-live-infra
priority: P1
effort: "26h"
branch: main
tags: [storefront, landing, cloudflare, public-api, order, seo, next16]
created: 2026-08-06
blockedBy: []
blocks: []
buildsOn: [260625-noelfoods-crm, 260628-product-image-ad-picker]
---

# NoelFoods Public Storefront — Master Plan

## Objective

Ship a public product catalog + order placement storefront at `noelfoods.store`, replacing the current Vercel landing. Orders flow into CRM as `source:WEB, status:NEW` for staff confirmation before stock/invoice commitment.

## Architecture Overview

```
┌─────────────────────┐         ┌─────────────────────────────┐
│  Cloudflare Pages   │  fetch  │  CRM (Dokku / manage.noel…) │
│  Static HTML (Next) │────────►│  GET /api/public/products   │
│  landing/           │         │  POST /api/public/orders    │
│  noelfoods.store    │         │  Turnstile verify + CORS    │
└─────────────────────┘         └─────────────────────────────┘
        │                                    │
        │ build-time fetch                   │ staff confirm
        ▼                                    ▼
   Static product grid              Order{NEW,WEB} → PROCESSING
   + client refresh                 + InventoryMovement + Invoice
```

## Key Decisions (Locked)

1. **Isolated subproject**: `landing/` — own `package.json`, Next.js 16.x, React 19, Tailwind 4, shadcn/ui. No root workspace changes.
2. **Static export**: `output: 'export'`; CF Pages build root `landing/`, output `out/`.
3. **No `/san-pham/[slug]`** — flat product grid only.
4. **Actor model**: nullable `Order.createdBy` for WEB orders + DB CHECK constraint + application invariant (no system user with login surface). FK `onDelete: Restrict` — user deletion blocked if they own orders.
5. **Two-phase order**: web submit → NEW (no stock/invoice) → staff confirm → PROCESSING (stock + invoice, atomic).
6. **CORS**: exact allowlist, no wildcard `*.pages.dev`. Explicit OPTIONS handlers with 204 valid / reject invalid. All error responses for valid-origin carry CORS headers. Preview domains managed via env var list.
7. **Turnstile**: site key in landing public env; secret in CRM env only.
8. **DNS**: CF Pages verified first on `*.pages.dev`, then DNS switch; `/manage/*` redirect preserved; Vercel kept during soak.
9. **Order code generation**: DB-backed `OrderSequence` singleton, `SELECT ... FOR UPDATE`, gap-free. Used by both POS and WEB. No count+timestamp fallback.
10. **Web idempotency**: `Order.webRequestId String? @unique`; client sends UUID per checkout attempt. Repeated requestId returns existing orderCode. DB CHECK enforces WEB↔non-null, POS↔null.
11. **Customer.phone non-unique**: never Prisma upsert by phone. Normalize → query up to 2 active matches → reuse if exactly 1, else create. No destructive identity overwrite.
12. **Delivery snapshots on Order**: `recipientName`, `recipientPhone`, `deliveryAddress` nullable on Order. DB CHECK requires name+phone for WEB. DTO/UI use snapshots, not Customer record.
13. **Confirmation lock order**: all product IDs sorted ascending (deterministic). POS and web confirm lock products in same order. Web confirm: preliminary read for IDs → lock products ascending → lock/re-read Order FOR UPDATE → revalidate NEW+WEB → finalize. Prevents deadlock.
14. **Telegram post-commit**: best-effort bounded/awaited call after tx commit; never rollback order on notification failure. Log failure via audit or structured server log. Pending order remains visible.
15. **Build-time product fetch**: bounded retry; if initial build fetch fails/empty unexpectedly → fail build so CF retains previous deployment. Runtime refresh failure keeps static products.
16. **Cart localStorage contains product data only**: checkout PII (name, phone, address) submitted directly to API, stored in CRM Customer/Order. Never in localStorage. Never log raw PII/Turnstile token.
17. **Success flow**: store returned order code in sessionStorage (not URL query). Clear cart after confirmed API success. RequestId persists across ambiguous retries, rotates after success or checkout payload change.
18. **Catalog displays all active products even when stock=0**: confirmation is the hard stock gate. Cleanup is go-live recommendation, not code blocker.
19. **Dependencies**: `bun add --exact` for all packages. Exact versions in package.json (no caret/open range). Frozen install (`--frozen-lockfile`) in CI.

## Phases

| # | Phase | Effort | Dependencies | Status |
|---|-------|--------|-------------|--------|
| 0 | Domain migration — order service refactor | 5h | — | ✅ done |
| 1 | Public products + orders API | 4h | P0 | ✅ done |
| 2 | Next.js 16 storefront foundation + catalog | 4h | P1 | ✅ done |
| 3 | Cart + checkout + order flow | 4h | P1, P2 | ✅ done |
| 4 | Content, SEO, image prompts | 2h | P2 | ✅ done |
| 5 | CRM web-order workflow UI | 4h | P0, P1 | ✅ done |
| 6 | Validation, Cloudflare, DNS cutover | 3h | P2, P3, P4, P5 | 🟡 code-complete, awaiting live infra (see below) |

### Phase 6 — Remaining Operational Steps (require live infrastructure access not available to the implementing agent)

All buildable artifacts for Phase 6 are complete and committed: `landing/public/_headers`,
`landing/public/_redirects`, `docs/dns-cutover-runbook.md`. The following steps require a
human with live account access to execute, per the runbook:

1. Create Cloudflare Pages project (build: `bun run build`, output `out`, root `landing`)
2. Set production env vars on CF Pages (`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`)
3. Generate real Cloudflare Turnstile production site/secret keys
4. Validate CSP + full E2E flow on CF Pages preview URL (checklist in runbook)
5. Run Lighthouse audit on preview
6. Perform DNS cutover for `noelfoods.store` + `www` (steps + rollback in runbook)
7. Set `TURNSTILE_SECRET` + `PUBLIC_ALLOWED_ORIGINS` on production Dokku CRM
8. Configure CRM origin firewall to Cloudflare IP ranges (or Authenticated Origin Pull) — required for `CF-Connecting-IP` trust
9. Post-cutover smoke tests + Google Search Console sitemap submission
10. 7-day soak monitoring before removing Vercel/preview CORS entries

See `docs/dns-cutover-runbook.md` for exact commands and full checklists.

## Operational Readiness

**Required before production cutover:**
- [ ] Shop contact info provided for `site.ts` config
- [ ] Cloudflare Pages + Turnstile production keys configured

**Recommended; owner may waive without blocking deploy:**
- [ ] Fix/deactivate the 1 active product missing an image
- [ ] Clean 52 products in `Không xác định` or hide category filter
- [ ] Import stock for products staff intends to confirm

The user explicitly chose to list every active product regardless of stock; stock cleanup is not a technical release gate.

## Accepted Operational Override

Current catalog displays **all active products regardless of stock level** (including stock=0). This is intentional:
- Customers see full menu; confirmation (staff action) is the hard stock gate.
- Staff sees "tồn không đủ" on confirm and must import stock first.
- Cleanup (deactivate out-of-stock products) remains go-live recommendation — not a code blocker.

## Risk Matrix

| Risk | L×I | Mitigation |
|------|-----|-----------|
| Confirmation fails (stock=0 for 66/68 products) | High | Admin imports stock before confirming; UI shows clear "tồn không đủ" |
| Spam orders | High | Turnstile + IP rate limit + manual confirm gate |
| Client price mutation | High | Server always re-snapshots from DB; schema rejects price field |
| Duplicate web submission (network retry) | High | webRequestId idempotency key; unique constraint catches race |
| Concurrent order code generation race | High | OrderSequence FOR UPDATE; no count fallback |
| DNS switch breaks CRM | Med | Verify CF preview first; `/manage/*` redirect tested; rollback DNS within 5min |
| R2 images not publicly accessible | Med | Verify public bucket/custom domain in P1 |
| POS regression from service extraction | Med | P0 runs existing POS test suite; no behavior change to POS path |
| Deadlock on multi-product confirm | Med | Deterministic ascending product ID lock order across POS and confirm |
| Build-time fetch fails → empty grid deployed | High | Fail build on empty/error; CF retains previous deployment |
| Telegram failure blocks order | Med | Post-commit best-effort; order persists regardless |

## File Ownership Matrix

| Phase | Owns (Create/Modify) |
|-------|---------------------|
| P0 | `prisma/schema.prisma`, `prisma/migrations/*`, `src/server/order-finalize.server.ts`, `src/server/order-sequence.server.ts`, `src/lib/pos.functions.ts` (extract only), `src/lib/types.ts` (add enums/schemas) |
| P1 | `src/routes/api.public.*.ts`, `src/server/public-api.server.ts`, `src/server/turnstile.server.ts`, `src/server/customer-resolution.server.ts` |
| P2 | `landing/**` (all new) |
| P3 | `landing/app/gio-hang/**`, `landing/app/dat-hang/**`, `landing/lib/**` |
| P4 | `landing/app/lien-he/**`, `landing/app/gioi-thieu/**`, `landing/app/chinh-sach/**`, `landing/app/sitemap.ts`, `landing/public/images/*` |
| P5 | `src/routes/don-hang.tsx`, `src/lib/orders.functions.ts`, `src/lib/web-order.functions.ts` |
| P6 | `landing/wrangler.toml` (if needed), Cloudflare dashboard config (external) |

## Success Criteria

- [ ] Landing live on CF Pages, `noelfoods.store` + `www` resolve correctly
- [ ] Lighthouse SEO ≥ 95; static HTML contains prices + JSON-LD (view-source verifiable)
- [ ] Order from landing → `status:NEW, source:WEB` visible in `/don-hang` + Telegram alert
- [ ] Staff confirm → stock deducted + invoice issued (same as POS)
- [ ] POST without valid Turnstile → rejected; mutated price → server uses DB price
- [ ] Duplicate requestId → returns same orderCode (no duplicate order)
- [ ] POS flow unchanged (regression test green)
- [ ] `/manage/*` redirect to `manage.noelfoods.store` preserved
- [ ] Build failure on empty product fetch (CF retains previous deploy)
