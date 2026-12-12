# Turnstile Removal Review

## Finding

- **P1 — success route clears the cart without proof that this tab just completed an order** (`landing/app/dat-hang/thanh-cong/page.tsx:17-21`). Visiting or reloading `/dat-hang/thanh-cong` now calls `clearCart()` even when `nf_order_code` is absent (a bookmarked/typed URL, stale browser history, or a direct link). This can erase an unrelated active cart. The change also stopped consuming `nf_order_code`, so the last order code remains visible for the lifetime of the tab. Gate cart clearing on a just-recorded success signal, and preserve the previous one-time session-key removal if that behavior is desired.

## Verified

- No Turnstile runtime/config reference remains in tracked non-documentation source: no widget import, API verification call, secret/site-key config, schema field, or CSP Cloudflare challenge origin.
- `webOrderInputSchema` remains strict and retains all non-Turnstile constraints; `requestId` remains UUID and is still passed to the transactional create/re-check flow.
- Orders keeps its exact-origin CORS validation and OPTIONS handling. Valid-origin error responses retain CORS headers.
- Orders retains its 5 requests/minute/IP limit before body parsing; products retains 30/minute/IP.
- Root route now explicitly bypasses session auth for both public endpoints, allowing their own CORS/handler logic to run.
- `git diff --check`, CRM build, landing typecheck/lint, and landing static build passed.

## Notes

- Historical plans/reports under `plans/` still describe Turnstile. They are not runtime references, but will mislead future maintainers unless revised or marked superseded.

## Unresolved Questions

- Is the success page intentionally meant to show the same order code after refresh/back navigation? If not, restore `sessionStorage.removeItem(ORDER_CODE_KEY)` after reading it.
