---
phase: "03"
title: "Cart, Checkout & Order Flow"
status: completed
priority: P1
effort: "4h"
dependencies: ["phase-01", "phase-02"]
---

# Phase 03 — Cart, Checkout & Order Flow

## Context

- Cart = localStorage (product data only — no PII)
- Checkout POSTs to `POST /api/public/orders` (Phase 01) with `requestId` UUID for idempotency
- Turnstile widget on checkout form (site key in `NEXT_PUBLIC_TURNSTILE_SITE_KEY`)
- `output: 'export'` means all interactivity is client-side
- Phase 01 server returns `{ ok: true, orderCode }` for both new and duplicate requestId

## Overview

Implement localStorage-based shopping cart (product data only), checkout form with Turnstile, order submission with UUID idempotency key, and success confirmation via sessionStorage.

## Key Insights

- **Cart localStorage contains product data only** (id, name, price, unit, imageUrl, qty). Checkout PII (name, phone, address) is submitted directly to API — never stored in localStorage. Never log raw PII/Turnstile token.
- Cart versioned key: `nf_cart_v1`. Parse error/version mismatch → clear and start fresh.
- **RequestId lifecycle**:
  - Generated as UUID when checkout page mounts (or when cart payload changes)
  - Persists across ambiguous network retries (timeout/network error → same requestId sent again)
  - **Rotates** after: (a) successful order confirmed, (b) cart items change, (c) checkout PII changes significantly
  - Stored in sessionStorage (survives page refresh within tab, not across tabs)
- **Success flow**: on confirmed API success (200 + orderCode), store orderCode in sessionStorage → navigate to success page → clear cart. Success page reads from sessionStorage. Generic message if absent.
- **Never expose orderCode in URL** (prevents accidental sharing/bookmarking of PII-adjacent data).
- Turnstile required for first creation; repeated requestId returns existing code without re-verification (server handles).

## Architecture / Data Flow

```
/gio-hang (client):
  Read localStorage cart → render items → edit qty / remove
  CTA: "Đặt hàng" → navigate to /dat-hang

/dat-hang (client):
  Form: name, phone, address (optional), note (optional)
  Turnstile widget renders
  requestId: generate or reuse from sessionStorage
  Submit → POST /api/public/orders { customerName, customerPhone, address, items, note, turnstileToken, requestId }
  Success (200 + orderCode) →
    1. Store orderCode in sessionStorage
    2. Clear cart from localStorage
    3. Rotate requestId (clear from sessionStorage)
    4. Navigate to /dat-hang/thanh-cong
  Network error / timeout → keep requestId → user can retry (idempotent)
  API error (4xx) → show error toast, re-enable form, reset Turnstile

/dat-hang/thanh-cong (client):
  Read orderCode from sessionStorage → show confirmation
  If sessionStorage absent → show generic "Đặt hàng thành công" (no code)
  Remove orderCode from sessionStorage after display
```

## Files

| Action | Path | Purpose |
|--------|------|---------|
| Create | `landing/lib/cart.ts` | Cart state (localStorage, product data only) |
| Create | `landing/lib/request-id.ts` | RequestId generation/persistence/rotation (sessionStorage) |
| Create | `landing/hooks/use-cart.ts` | React hook wrapping cart operations |
| Create | `landing/app/gio-hang/page.tsx` | Cart page (`'use client'`) |
| Create | `landing/app/dat-hang/page.tsx` | Checkout form page (`'use client'`) |
| Create | `landing/app/dat-hang/thanh-cong/page.tsx` | Order success page (`'use client'`) |
| Create | `landing/components/cart-item-row.tsx` | Cart item with qty controls |
| Create | `landing/components/checkout-form.tsx` | Form with validation + Turnstile + requestId |
| Create | `landing/components/turnstile-widget.tsx` | Turnstile script loader + render |
| Modify | `landing/components/product-card.tsx` | Wire add-to-cart |
| Modify | `landing/components/navbar.tsx` | Cart count badge |

## Detailed Steps

1. **Cart module** (`landing/lib/cart.ts`)
   - Key: `nf_cart_v1`, version: 1
   - `CartItem` type: `{ productId, name, price, unit, imageUrl, qty }` — **product data only, no PII**
   - `getCart()`: read + parse. Version mismatch / parse error → empty + clear.
   - `setCart(items)`: write versioned payload
   - `addToCart(product, qty=1)`: increment or push (cap 99)
   - `updateQty(productId, qty)`: set; if 0 → remove
   - `removeFromCart(productId)`: filter out
   - `clearCart()`: remove key
   - `getCartCount()`: sum quantities
   - `getCartTotal()`: sum(price × qty) — display only, server re-snapshots

2. **RequestId module** (`landing/lib/request-id.ts`)
   - `getOrCreateRequestId(cartFingerprint: string): string`
     - Read `nf_request_id` + `nf_request_cart_fp` from sessionStorage
     - If exists AND fingerprint matches → return existing ID (retry scenario)
     - If fingerprint changed → rotate: generate new UUID, store with fingerprint
     - If absent → generate new UUID, store
   - `rotateRequestId(): void` — clear from sessionStorage (after success)
   - `cartFingerprint(items: CartItem[]): string` — deterministic hash of sorted productIds+qtys
   - When checkout PII changes significantly (phone changes) → also rotate

3. **useCart hook** (`landing/hooks/use-cart.ts`)
   - `useState<CartItem[]>` initialized in useEffect (avoid SSR mismatch)
   - Exposed: `items, addItem, updateQty, removeItem, clearCart, total, count`
   - Emit `cart-updated` event for navbar badge

4. **Cart page** (`/gio-hang`) — `'use client'`
   - List cart items: image, name, unit, price, qty (1-99), remove
   - Empty state: CTA to `/san-pham`
   - Footer: total + "Đặt hàng" → Link to `/dat-hang`

5. **Checkout page** (`/dat-hang`) — `'use client'`
   - Guard: empty cart → redirect to `/gio-hang`
   - Form: customerName (required), customerPhone (VN pattern), address (optional), note (optional)
   - Order summary: items + total (read-only)
   - Turnstile widget (managed mode)
   - Submit:
     - Client-side validate
     - Get/create requestId (using cart fingerprint)
     - POST to API with `{ ...formData, items: cartItems.map(pick productId+qty), turnstileToken, requestId }`
     - **On 200 success**: store orderCode in sessionStorage → clearCart → rotateRequestId → navigate to success
     - **On network error/timeout**: keep requestId (user can retry safely)
     - **On 4xx error**: show error toast, re-enable form, reset Turnstile
   - Submit button: disabled during submission (prevents double-click)

6. **Turnstile widget** (`landing/components/turnstile-widget.tsx`)
   - Script: `https://challenges.cloudflare.com/turnstile/v0/api.js`
   - Render + callback for token
   - Reset method for error retry
   - Ad-blocker fallback message

7. **Success page** (`/dat-hang/thanh-cong`) — `'use client'`
   - Read `nf_order_code` from sessionStorage
   - If present: show ✅ + order code + message
   - If absent: show generic "Đặt hàng thành công" (no code — handles direct navigation/refresh)
   - Show hotline + Zalo for questions
   - Remove orderCode from sessionStorage after display
   - CTA: "Tiếp tục mua sắm" → `/san-pham`
   - **No URL query params** for order code

8. **Wire product card** — onClick → addItem, toast notification

9. **Navbar cart badge** — listen `cart-updated`, show count (hydrates client-only)

## Todo List

- [x] Create cart module (product data only, versioned)
- [x] Create requestId module (sessionStorage, fingerprint-based rotation)
- [x] Create useCart hook
- [x] Build /gio-hang page
- [x] Build /dat-hang page with form + Turnstile + requestId
- [x] Create Turnstile widget component
- [x] Build /dat-hang/thanh-cong success page (sessionStorage, generic fallback)
- [x] Wire add-to-cart in product cards
- [x] Wire cart count in navbar
- [x] `bun run build` in landing/ succeeds
- [x] Manual E2E: add products → cart → checkout → submit → success

## Tests / Validation

| Test Case | Expected |
|-----------|----------|
| Add product → localStorage has product data only | No PII in stored cart |
| Add same product → qty increments | qty=2, not duplicate |
| Set qty 0 → removed | Item gone |
| Cart version mismatch → cleared | Fresh empty cart |
| localStorage unavailable → graceful in-memory | No crash |
| Checkout empty cart → redirect | Sent to /gio-hang |
| Submit without Turnstile → blocked | Validation prevents |
| Invalid phone → client error | Shown before API call |
| **Success → orderCode in sessionStorage (not URL)** | No query param on success URL |
| **Success page without sessionStorage → generic message** | Shows "đặt hàng thành công" |
| **Cart cleared only after confirmed success** | Cart persists on network error |
| **RequestId reused on network timeout retry** | Same UUID sent |
| **RequestId rotates after success** | New UUID for next checkout |
| **RequestId rotates on cart change** | Fingerprint mismatch → new UUID |
| API returns error → form re-enabled | Retry possible, Turnstile resets |
| Rapid double-click → single request | Button disabled |
| **localStorage corruption → cart clears gracefully** | No crash, empty cart |
| **Hydration mismatch (SSR 0 vs client count)** | Acceptable flash, no error |
| **Cart contains no PII** | grep localStorage key → only product fields |

## Success Criteria

- [x] Full flow: browse → add → cart → checkout → submit → success
- [x] Cart persists (localStorage, product data only)
- [x] Turnstile token included in submission
- [x] RequestId provides idempotency (same ID on retry, rotates on success/change)
- [x] Order code stored in sessionStorage, not URL
- [x] Cart cleared only after confirmed API success
- [x] Double-submission prevented (UI + requestId)
- [x] Cart versioning handles schema evolution
- [x] All pages build as static HTML
- [x] No PII in localStorage; never log raw PII/token

## Risks

| Risk | Mitigation |
|------|-----------|
| Turnstile blocked by ad-blocker | Show fallback message |
| Cart data stale (price changed) | Server re-snapshots; display discrepancy resolved on staff confirm call |
| Hydration flash on cart count | Minimal: 0→actual on hydrate, acceptable |
| sessionStorage cleared (incognito close) | Success page shows generic message — still functional |

## Security

- No secrets in landing — site key is public
- **Cart localStorage = product data only** (no PII)
- **Checkout PII sent directly to API** → stored in CRM Customer/Order
- Phone/name validated client-side AND server-side
- RequestId prevents duplicate orders on network retry
- Never log raw PII or Turnstile token client-side

## Next Steps

→ Phase 04: content pages, SEO metadata, image assets
→ Phase 06: E2E validation of full flow
