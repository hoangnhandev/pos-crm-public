# Reviewer — 2-Bug Fix (BUG-1 Customer Tag persist + BUG-2 P&L auto-refresh)

**Date:** 2026-06-27 11:50 | **Reviewer:** code-reviewer | **Scope:** review-diff.txt + live code
**Stack:** TanStack Start + Prisma 7 + Postgres + TanStack Query v5.83

---

## Verdict (dual)

| Axis                                | Result       | Notes                                                               |
| ----------------------------------- | ------------ | ------------------------------------------------------------------- |
| **Spec (both bugs fixed per plan)** | **PASS**     | BUG-1 + BUG-2 fully wired end-to-end; matches phase-01/02 steps 1:1 |
| **Quality**                         | **APPROVED** | No blocking issues. 3 minor non-blocking nits.                      |
| **Critical count**                  | **0**        |                                                                     |

---

## Spec compliance — BUG-1 (Customer tag persist)

| Plan step                                                                | Implemented | Where                                                             |
| ------------------------------------------------------------------------ | ----------- | ----------------------------------------------------------------- |
| Prisma `enum CustomerTag { VIP THUONG LE }` + `tag @default(THUONG)`     | YES         | `prisma/schema.prisma:169-181`                                    |
| Migration `add_customer_tag` (CREATE TYPE + ADD COLUMN DEFAULT 'THUONG') | YES         | `prisma/migrations/20260627044224_add_customer_tag/migration.sql` |
| `CustomerDTO.tag: "vip"\|"thuong"\|"le"`                                 | YES         | `src/lib/types.ts:101`                                            |
| `customerInputSchema.tag = z.enum(...).default("thuong")`                | YES         | `src/lib/types.ts:192`                                            |
| `toCustomerDTO`: `tag: row.tag.toLowerCase()`                            | YES         | `src/server/customer-service.server.ts:15`                        |
| `createCustomer` saves `data.tag.toUpperCase()`                          | YES         | `src/lib/customers.functions.ts:29`                               |
| `updateCustomer` saves `patch.tag.toUpperCase()` (conditional)           | YES         | `src/lib/customers.functions.ts:56-58`                            |
| `dtoToView` reads `c.tag` (drops name-derive heuristic)                  | YES         | `src/routes/khach-hang.tsx:126`                                   |
| `CustomerDialog.submit()` sends `tag: form.tag` + signature updated      | YES         | `khach-hang.tsx:537` + 483-491                                    |

**Spec PASS** — every plan step present.

## Spec compliance — BUG-2 (P&L auto-refresh)

| Plan step                                                             | Implemented                | Where                       |
| --------------------------------------------------------------------- | -------------------------- | --------------------------- |
| `qk.pnlAll = ["pnl"] as const` (prefix)                               | YES                        | `src/lib/query-keys.ts:17`  |
| 3 mutations `onSuccess` += `invalidateQueries({queryKey: qk.pnlAll})` | YES (create/update/delete) | `dong-tien.tsx:106,117,128` |

**Spec PASS.**

---

## Quality analysis

### Type-safety of `as "VIP"|"THUONG"|"LE"` casts — SAFE

- Input gate: `customerInputSchema.tag = z.enum(["vip","thuong","le"])` (types.ts:192). Any value reaching `createCustomer`/`updateCustomer` has already passed `.parse()` in the `.validator()`, so only the 3 lowercase literals can reach `.toUpperCase()`. The cast is a sound narrowing, not a coercion — no bad value can sneak through.
- `createCustomer` line 29 `(data.tag ?? "thuong")`: `data.tag` is `string` (from zod enum, non-optional w/ default), so `?? "thuong"` is defensive belt-and-suspenders — never triggers. Harmless.
- `updateCustomer` line 56: `patch.tag` type is `"vip"|"thuong"|"le"|undefined` (partial). The `!== undefined` guard correctly skips when absent → partial update semantics correct. **No regression on PATCH tag-omitted path.**

### `customerUpdateSchema = customerInputSchema.partial()` — CORRECT for tag

- `.partial()` makes `tag?: "vip"|"thuong"|"le" | undefined`. The zod `.default("thuong")` on the input schema is **stripped** by `.partial()` (zod wraps the inner schema; partial makes the _key_ optional, default on inner only fires when key present-and-undefined). Verified: omitting `tag` from a PATCH body → `patch.tag === undefined` → skipped. Including `tag: "vip"` → mapped. **Correct partial-update behavior.** (Minor: sending `tag: undefined` explicitly would also be skipped — acceptable.)

### Regression — other CustomerDTO consumers

- `src/routes/ban-hang.tsx:545-553` `CustomerSelector` consumes `CustomerDTO` but reads only `.name`/`.phone` (lines 567-573). Adding `.tag` to DTO is **additive, non-breaking**. No PDF/invoice/order-detail code path touches `customer.tag` (grepped `hoa-don.tsx`/`don-hang.tsx`/print libs — zero hits). **No regression.**
- `getCustomers` uses no Prisma `select:` (full row) → `row.tag` always populated → `toCustomerDTO` cannot throw on undefined. **Safe.**
- Only producer of `CustomerDTO` is `toCustomerDTO` (3 call sites in `customers.functions.ts`, all map through it). No manual construction bypasses the mapping. **Single source of truth — good.**

### BUG-2 partial-match semantics — CORRECT (TanStack v5)

- `@tanstack/react-query ^5.83.0`. In v5 `invalidateQueries({queryKey: ["pnl"]})` uses **partial deep-equality** by default → matches any query whose key starts with `["pnl", ...]`.
- Live query: `qk.pnl(pnlRange)` = `["pnl", "<start>_<end>"]` (dong-tien.tsx:92). Prefix `["pnl"]` matches → refetch fires. **Correct.** Verified browser test: create/edit/delete all refresh.
- No `exact: true` anywhere → no surprise.

### Concurrency / async ordering

- No shared mutable state introduced. Mutations are sequential server fns; `invalidateQueries` is fire-and-forget (TanStack handles scheduling). No race.

### Error boundaries

- `createServerFn` handlers unchanged in shape; `getCurrentUser()` still first line (auth default-deny preserved). No new uncaught throw paths. `.toUpperCase()` on a zod-validated string cannot throw.

### Auth/authz

- No auth change. Both `createCustomer`/`updateCustomer` still call `await getCurrentUser()` before any DB write. Tag field carries no privilege escalation surface (validated enum).

### Data leaks

- No PII/secret/stack-trace added to client payload. `tag` is non-sensitive marketing classification.

### Backwards compat / DB

- Migration is additive: new NOT NULL column with `DEFAULT 'THUONG'`. Existing rows backfilled to THUONG (matches plan intent: Customer#1 → THUONG). No data loss, no breaking change to existing rows. Enum values uppercase — consistent with `OrderStatus`/`PaymentStatus`/`InvoiceStatus` convention.

### Input validation

- Tag validated at server boundary via zod enum (3 values only). No injection surface.

---

## Issues found

| #   | Sev      | Issue                                                                                                                                                                                                                                | Location                    | Recommendation                                                                    |
| --- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- | --------------------------------------------------------------------------------- |
| 1   | **Low**  | **Stale comment** — `dtoToView` doc still says "tag suy đoán: tên 'Khách lẻ' → le... VIP dựa trên doanh thu — chưa có ở Phase 03, nên mặc định thuong". Code no longer derives from name; comment now misleading.                    | `khach-hang.tsx:113-115`    | Update comment to "tag đọc từ DTO (đã persist DB)".                               |
| 2   | **Low**  | **Redundant `toForm` remap** — `tag: c.tag === "vip" ? "vip" : c.tag === "le" ? "le" : "thuong"` is a no-op identity map now that `Customer.tag` is already typed `CustomerTag`. Was defensive when tag was derived; now dead logic. | `khach-hang.tsx:467`        | Simplify to `tag: c.tag`.                                                         |
| 3   | **Info** | **Dead `?? "thuong"` fallback** — `createCustomer` `(data.tag ?? "thuong")`: zod schema already defaults tag, so `data.tag` is always defined. Harmless but misleading (implies tag can be missing).                                 | `customers.functions.ts:29` | Optional: drop to `data.tag.toUpperCase()`. Keep if you want belt-and-suspenders. |

No Medium/High/Critical issues.

---

## Positive observations

- Clean server-boundary mapping: enum stays SCREAMING in DB (matches sibling enums), lowercase in client. Single mapping point in `toCustomerDTO` + symmetric `.toUpperCase()` at write — DRY.
- `customerUpdateSchema.partial()` correctly inherits the tag enum constraint for free — no duplicated validation.
- BUG-2 fix is minimal and idiomatic TanStack (prefix key) — no over-engineering.
- Migration additive + defaulted → zero-downtime backfill.
- Auth preserved on both write paths.
- No new files / no scope creep — YAGNI/KISS respected.

---

## Unresolved questions

- None blocking. (Optional product Q, out of review scope: should `deactivateCustomer`/`getCustomers` filter consider tag? Not required by either bug.)

---

**Status:** DONE
**Spec verdict:** PASS (both bugs)
**Quality verdict:** APPROVED — 0 Critical, 0 High, 0 Medium, 3 Low/Info nits (all optional, non-blocking)
