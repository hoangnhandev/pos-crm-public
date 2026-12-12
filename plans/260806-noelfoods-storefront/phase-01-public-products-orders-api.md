---
phase: "01"
title: "Public Products & Orders API"
status: completed
priority: P1
effort: "4h"
dependencies: ["phase-00"]
---

# Phase 01 — Public Products & Orders API

## Context

- [src/routes/api.cron.auto-post.ts](../../src/routes/api.cron.auto-post.ts) — TanStack Start server route pattern
- [src/server/security.server.ts](../../src/server/security.server.ts) — existing security utilities
- [src/server/telegram-service.server.ts](../../src/server/telegram-service.server.ts) — notification pattern
- Phase 00 provides: `OrderSequence`, `generateOrderCode(tx)`, `webRequestId` field, delivery snapshot fields, CHECK constraints

## Overview

Two public HTTP endpoints on the CRM: product listing (GET) and order placement (POST). Protected by CORS exact-allowlist with explicit OPTIONS handlers, Cloudflare Turnstile verification, IP rate limiting, and strict input validation. No auth required.

## Key Insights

- CORS must be exact-match allowlist. No wildcard `*.pages.dev`. Explicit OPTIONS handlers returning 204 for valid origins, rejecting invalid.
- **All error responses for requests from valid origins** must carry CORS headers (browser won't show error details otherwise).
- IP extraction: `CF-Connecting-IP` header (Cloudflare proxy), fallback to **first** `X-Forwarded-For` value only under trusted proxy deployment. Never last value. Document operational proxy trust requirement.
- Rate limit is secondary defense to Turnstile — not primary spam gate.
- Customer.phone is non-unique: query up to 2 matches, reuse only if exactly 1.
- Order creation is **one atomic transaction**: customer resolution + sequence + order/items. Sets `date: new Date()`, status `NEW`, no movements/invoice.
- **Idempotency**: client sends UUID `requestId`; if existing order has same `webRequestId` → return that order's code. Unique constraint race returns same result.
- **Telegram**: post-commit, bounded/awaited (5s timeout), never rollback. Log failure.
- OPTIONS support: add compile/smoke spike verifying TanStack Start supports raw OPTIONS handlers.

## Architecture / Data Flow

```
Landing (client)                     CRM Server
─────────────────                    ──────────────
OPTIONS /api/public/*  ──────►  Valid origin → 204 + CORS headers
                                Invalid origin → no CORS headers (browser blocks)

GET /api/public/products  ──────►  CORS check → query active products → respond JSON
                                   Cache-Control: public, s-maxage=60

POST /api/public/orders   ──────►  CORS check (error responses carry CORS if valid origin)
                                   → Extract IP (CF-Connecting-IP / first XFF)
                                   → Rate-limit IP (secondary to Turnstile)
                                   → verify Turnstile token
                                   → Zod strict validate body (reject extra fields, dup productIds)
                                   → ONE transaction:
                                     1. Check webRequestId idempotency (return existing if found)
                                     2. Resolve customer (normalize phone, 0/1/>1 match logic)
                                     3. Snapshot prices from DB (reject inactive/missing)
                                     4. Generate order code (OrderSequence FOR UPDATE)
                                     5. Create Order{source:WEB, status:NEW, createdBy:null, date:now}
                                     6. Create OrderItems (price+cost snapshots)
                                   → POST-COMMIT: Telegram notify (bounded 5s, log failure)
                                   → respond {ok, orderCode}
```

## IP Extraction Policy

```
Priority:
1. CF-Connecting-IP header (set by Cloudflare; trusted when origin-firewall restricts to CF IPs)
2. First value of X-Forwarded-For (only if deployment confirms single trusted reverse proxy)
3. socket remoteAddress (direct, no proxy)

NEVER use last X-Forwarded-For value (attacker-controlled in multi-proxy).

Operational note: Dokku behind Cloudflare must:
- Firewall origin to Cloudflare IPs only (or use Authenticated Origin Pull)
- Trust CF-Connecting-IP as ground truth
- Document this in deploy runbook
```

## Customer Resolution Logic (non-unique phone)

```
resolveCustomer(tx, { name, phone, address }):
  1. Normalize phone (strip spaces, leading +84→0, validate VN format)
  2. Query: tx.customer.findMany({ where: { phone: normalized, active: true }, take: 2 })
  3. Match count:
     - 0 matches → create new Customer { name, phone, address, tag: 'LE' }
     - 1 match → reuse. Update ONLY safe missing data:
       - If customer.address is null/empty AND address provided → update address
       - NEVER overwrite existing name (avoid wrong-identity overwrite)
       - NEVER overwrite existing address if already set
     - >1 matches → create new Customer (ambiguous; avoid destructive identity merge)
  4. Return customerId
```

## Files

| Action | Path | Purpose |
|--------|------|---------|
| Create | `src/routes/api.public.products.ts` | GET + OPTIONS /api/public/products |
| Create | `src/routes/api.public.orders.ts` | POST + OPTIONS /api/public/orders |
| Create | `src/server/public-api.server.ts` | CORS helper (OPTIONS 204/reject), rate-limit, IP extraction |
| Create | `src/server/turnstile.server.ts` | Turnstile siteverify wrapper |
| Create | `src/server/customer-resolution.server.ts` | resolveCustomer (0/1/>1 logic) |
| Modify | `src/lib/types.ts` | Add `webOrderInputSchema` (.strict()), `PublicProductDTO` |

## Detailed Steps

1. **CORS utility** (`src/server/public-api.server.ts`)
   - Read `PUBLIC_ALLOWED_ORIGINS` env (comma-separated). Default empty = reject all.
   - `validateOrigin(request): string | null`: check `Origin` header against exact allowlist. Return matched origin or null.
   - `corsHeaders(origin: string)`: return `{ 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' }`.
   - `handleOptions(request): Response`: if valid origin → 204 with CORS headers. If invalid → 403 no CORS headers.
   - `corsResponse(origin: string | null, status, body)`: wraps response; if origin valid, attaches CORS headers to ALL responses (including errors).

2. **IP extraction** (same file)
   - `extractClientIP(request): string`
   - Priority: `CF-Connecting-IP` → first comma-separated value of `X-Forwarded-For` → socket remote. Trim whitespace.
   - JSDoc documents operational trust requirement.

3. **Rate limiter** (same file)
   - In-memory `Map<string, { count: number, windowStart: number }>`.
   - Window: 1 minute. Max: 5 order POSTs per IP/min; 30 products GET per IP/min.
   - `checkRateLimit(ip, key, max, windowMs): { allowed: boolean }`.
   - Stale entries pruned on each call (cap 10k entries).
   - Rate limit is **secondary** to Turnstile — documented.

4. **Turnstile verification** (`src/server/turnstile.server.ts`)
   - `verifyTurnstile(token: string, ip: string): Promise<boolean>`
   - POST to `https://challenges.cloudflare.com/turnstile/v0/siteverify` with `{ secret, response: token, remoteip: ip }`
   - Timeout 5s → return false. Fail-closed.
   - **Never log raw Turnstile token.**

5. **Customer resolution** (`src/server/customer-resolution.server.ts`)
   - `resolveCustomer(tx, { name, phone, address }): Promise<number>` (returns customerId)
   - Implements 0/1/>1 logic as documented above.
   - Never Prisma `upsert` by phone.

6. **Input schema** (in `src/lib/types.ts`)
   ```ts
   export const webOrderInputSchema = z.object({
     customerName: z.string().trim().min(1).max(100),
     customerPhone: z.string().trim().min(9).max(15).regex(/^0\d{8,13}$/),
     address: z.string().trim().max(500).optional(),
     items: z.array(z.object({
       productId: z.number().int().positive(),
       qty: z.number().int().min(1).max(99),
     })).min(1).max(20)
       .refine(items => new Set(items.map(i => i.productId)).size === items.length,
         { message: 'Duplicate productId not allowed' }),
     note: z.string().trim().max(500).optional(),
     turnstileToken: z.string().min(1),
     requestId: z.string().uuid(),
   }).strict(); // reject any extra fields
   ```

7. **GET /api/public/products** (`src/routes/api.public.products.ts`)
   - **OPTIONS handler**: `handleOptions(request)` → 204/403
   - CORS check (allow no-origin for build-time fetch)
   - Query: active products, select id/name/salePrice/imageUrl/category/unit, orderBy name asc
   - Map to `PublicProductDTO[]`: `{ id, name, price, imageUrl, category, unit }`
   - **Excludes** costPrice, stock
   - Response: `Cache-Control: public, s-maxage=60, stale-while-revalidate=120`
   - Rate limit: 30/min/IP

8. **POST /api/public/orders** (`src/routes/api.public.orders.ts`)
   - **OPTIONS handler**: same pattern
   - CORS check (strict — must have valid Origin). Error responses carry CORS if origin valid.
   - Body size cap: reject > 8KB before parsing
   - Validate with `webOrderInputSchema` (`.strict()` rejects extra fields)
   - Rate limit: 5/min/IP
   - **Idempotency pre-check before Turnstile**: query by validated `requestId`; if an order already exists, return the same `{ ok: true, orderCode }` immediately. This permits safe retry after a lost response even though the original Turnstile token is one-time. Return no PII.
   - If no existing order, verify Turnstile → reject if invalid
   - **Single transaction**:
     1. **Repeat idempotency check inside tx**: `tx.order.findUnique({ where: { webRequestId: data.requestId } })` — closes the pre-check/create race; if found, return existing code
     2. **Resolve customer**: `resolveCustomer(tx, { name, phone, address })`
     3. **Snapshot products**: query active products by sorted IDs, reject if any inactive/missing
     4. **Generate order code**: `generateOrderCode(tx)` (FOR UPDATE on OrderSequence)
     5. **Create Order**: `{ source: 'WEB', status: 'NEW', payment: 'DEBT', paymentMethod: 'CASH', createdBy: null, discount: 0, vatPct: 0, date: new Date(), webRequestId: data.requestId, recipientName: data.customerName, recipientPhone: normalized phone, deliveryAddress: data.address ?? null }`
     6. **Create OrderItems**: snapshot name, unit, price (salePrice), costPriceSnapshot (costPrice), qty
   - **Post-commit Telegram** (outside transaction):
     - Bounded await (5s timeout via AbortController/Promise.race)
     - On failure: log via `logAudit` or structured server log (`console.error` with orderId context)
     - **Never** rollback order on notification failure
     - **Never** fire-and-forget (unobserved promise)
   - Respond `{ ok: true, orderCode }` (200)
   - **Unique constraint race on webRequestId**: catch Prisma P2002, re-query order by webRequestId, return existing code

9. **OPTIONS compile/smoke spike**
   - Before full implementation, verify TanStack Start raw routes support OPTIONS method
   - Add minimal OPTIONS handler to one route, build + test via `curl -X OPTIONS`
   - If framework doesn't support: document workaround (nitro routeRules or plugin)

## Todo List

- [x] Spike: verify TanStack Start OPTIONS handler support (build + curl test)
- [x] Create CORS + rate-limit + IP extraction utility
- [x] Create Turnstile verification service
- [x] Create customer resolution service (0/1/>1 match logic)
- [x] Create GET /api/public/products route with OPTIONS
- [x] Create POST /api/public/orders route with OPTIONS
- [x] Add `webOrderInputSchema` (.strict(), requestId UUID, no dup productIds) to types
- [x] Add `TURNSTILE_SECRET` and `PUBLIC_ALLOWED_ORIGINS` to `.env.example`
- [x] `bunx tsc --noEmit` passes
- [x] `bun run build` succeeds

## Tests / Validation

| Test Case | Expected |
|-----------|----------|
| GET /api/public/products (valid origin) | 200, array without costPrice/stock |
| GET /api/public/products (no origin, build-time) | 200 (allow for SSG) |
| GET /api/public/products (bad origin) | 403 no CORS headers |
| OPTIONS /api/public/products (valid origin) | 204 + CORS headers |
| OPTIONS /api/public/products (invalid origin) | 403 no CORS headers |
| OPTIONS /api/public/orders (valid origin) | 204 + CORS headers |
| POST valid order with Turnstile | 200 `{ok, orderCode}` |
| POST without Turnstile token | 400 (schema rejects) |
| POST with invalid Turnstile token | 403 Turnstile failed (CORS headers present if valid origin) |
| POST with extra fields in body | 400 (.strict() rejects) |
| POST with duplicate productIds | 400 validation error |
| POST missing requestId | 400 schema rejects |
| POST with qty > 99 | 400 |
| POST with > 20 items | 400 |
| POST with body > 8KB | 413 |
| POST 6th request in 1 min same IP | 429 (with CORS if valid origin) |
| POST with non-existent productId | 400 product not found |
| POST with inactive product | 400 product not active |
| **Idempotency: same requestId twice** | Second returns same orderCode, no duplicate order |
| **Idempotency: concurrent same requestId** | One succeeds; other catches P2002, returns same code |
| **Customer: phone matches 1 active** | Reuses customer; updates only missing address |
| **Customer: phone matches >1 active** | Creates new customer |
| **Customer: phone matches 0** | Creates new customer with tag LE |
| **Customer: name mismatch on single match** | Does NOT overwrite existing name |
| Origin = `evil.pages.dev` | 403 |
| **Telegram fails (5s timeout)** | Order still persisted, failure logged |
| **Telegram success** | Post-commit notification sent; order already committed |
| **Order.date set to server now** | Verify order.date ≈ now (not null, not client-supplied) |
| Error response from valid origin | Carries CORS headers |
| IP from CF-Connecting-IP | Extracted correctly |
| IP from X-Forwarded-For (first value) | First value only used |

## Success Criteria

- [x] Products endpoint returns active products, no sensitive fields
- [x] Order endpoint creates Order(NEW, WEB, createdBy=null, date=now) + OrderItems with server-side price snapshots
- [x] webRequestId persisted; duplicate returns same orderCode
- [x] Customer resolution handles 0/1/>1 phone matches correctly; never upserts by phone
- [x] Delivery snapshots (recipientName/Phone/Address) stored on Order
- [x] Turnstile rejects invalid tokens (fail-closed)
- [x] Rate limit rejects excessive requests (secondary to Turnstile)
- [x] CORS rejects unauthorized origins; OPTIONS returns 204 for valid
- [x] Error responses carry CORS headers for valid-origin requests
- [x] Telegram post-commit, bounded, logged on failure, never rollbacks order
- [x] No stock movements or invoices created at this stage
- [x] Schema `.strict()` rejects extra fields; duplicate productIds rejected

## Risks

| Risk | Mitigation |
|------|-----------|
| Turnstile secret not configured → all orders rejected | Fail-closed intentional; document in deploy runbook |
| In-memory rate limit resets on restart | Secondary to Turnstile; acceptable for single-instance |
| Build-time fetch needs no-origin access | Allow GET without Origin (safe: read-only) |
| TanStack Start doesn't support OPTIONS | Spike first; fallback via nitro plugin/routeRules |
| Customer phone match creates duplicate | Acceptable: staff reviews; avoids destructive overwrite |

## Security

- No auth endpoints exposed — gated by Turnstile + rate limit
- Server snapshots all prices — client cannot influence price/cost
- `costPrice` and stock never exposed
- Body size limit + strict schema prevent payload abuse
- Phone normalization: strip leading +84, trim. VN regex validated.
- **Never log raw PII (phone/name beyond audit)** or Turnstile token
- IP extraction documented with proxy trust requirement
- webRequestId prevents duplicate order creation on network retry

## Next Steps

→ Phase 02: landing fetches GET /api/public/products at build time
→ Phase 03: landing POSTs to /api/public/orders at checkout with requestId
