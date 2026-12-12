# Phase 05 — Tools (Prisma queries) + order-code pairing atomic tx

## Context Links

- Report: `plans/reports/researcher-260628-0020-gemini-toolcalling-patterns.md` (Prisma queries — ground truth, sections 5)
- Phase 03: `sessionService.transitionToPaired`
- Phase 04: `TOOL_HANDLERS`, `executeToolSafely`
- Existing pattern: `src/lib/inventory.functions.ts` (getStockLevels groupBy); **`src/lib/reports.functions.ts` (CRM debt display — line 71 dashboard, 184 getOutstandingDebts)**
- **`src/lib/order-totals.ts`** (`computeOrderTotals` — REUSE, do NOT reimplement)
- Schema: `Order.code @unique` (line 192), `OrderItem.price/qty`, `PaymentStatus`, `OrderStatus`, **`Transaction{type INCOME/EXPENSE, category, amount, refType, refId}` (line 264)**

## Overview

- **Priority**: P1
- **Status**: pending
- **Effort**: 5h
  Implement 4 read tools + atomic order-code pairing transaction. Real Prisma queries (NO mock). **F1-debt: `getOutstandingDebt` SUBTRACTS `Transaction`(INCOME, refType=Order) partial payments.** **F2: pair-flood hard gate FIRST + uniform error.** Injection sanitizer + DROP note fields. Register handlers into `TOOL_HANDLERS`.

## Key Insights (from researcher §5 + red-team F1-debt/F2)

- `searchProducts`: reuse `getStockLevels` groupBy pattern — `inventoryMovement.groupBy({by:['productId'], _sum:{delta:true}})` → stockMap → `product.findMany` fuzzy `name contains insensitive` where `active:true` → top-N.
- `getActiveOrders`: `order.findMany({where:{customerId, status:'PROCESSING'}, include:{items:{select:{name,qty,unit,price}}}})`.
- **`getOutstandingDebt` (F1-debt FIXED — DIVERGENCE FROM CRM UI)**: `order.findMany({where:{customerId, payment:'DEBT', status:{not:'CANCELLED'}}, include items})`. Per-order total via `computeOrderTotals({items, discount, vatPct}).total` (REUSE `src/lib/order-totals.ts`). **THEN subtract partial payments: `prisma.transaction.aggregate({_sum:{amount}, where:{type:'INCOME', category:'Thu khách', refType:'Order', refId: order.id}})`** (or `refId:{in: orderIds}` bulk). `remaining = orderTotal − paymentsSum`. **CRM's `reports.functions.ts:71,184` ignore these payments — bot MUST subtract (red-team F1). Open Q in plan.md: admin decides whether to also fix CRM UI; recommend file follow-up.**
- `getCustomer`: profile by id — fields whitelist only. **DROP `note` field** (injection vector, F3) unless explicitly needed → MVP: return `{name, tag}` only.
- **Pairing (F2)**: `verifyPairingCode(oaUserId, orderCode)`:
  1. **pair-flood gate FIRST** (before any DB lookup): check oaUserId-keyed attempt log; if locked-out → throw uniform error.
  2. validate `/^DH-\d{4,}$/`.
  3. `prisma.$transaction` → `SELECT id,customerId FROM "Order" WHERE code=$1 FOR UPDATE`.
  4. **UNIFORM error** for not-found / already-linked / customer-inactive → all throw SAME generic `"Mã không hợp lệ."` (no enumeration oracle). Log detailed reason to AuditLog only.
  5. set `Customer.oaUserId` (`@unique` guards race #12); if re-pairing, **invalidate prior BotSession** (clear old oaUserId/session — S1 multi-Zalo).
  6. upsert `BotSession` PAIRED + write AuditLog `bot_pair` (M7).
- `customerId` bound to `session.customerId` server-side; IGNORE LLM args for identity.

## Requirements

### Functional

- `searchProducts(query, topN=5)` — fuzzy name, active only, return {name, sku, salePrice, unitName, stock}. Stock 0 → "hết hàng"; negative → flag anomaly (scenario #44).
- `getActiveOrders(customerId)` — PROCESSING only, top-N by date desc, summarize if >50 (scenario #17).
- **`getOutstandingDebt(customerId)` (F1-debt FIXED)** — DEBT orders excluding CANCELLED; per-order `remaining = computeOrderTotals(order) − sum(Transaction INCOME category:'Thu khách' refType:Order refId:order.id)`; total + per-order breakdown + aging. 0 debt → explicit "không có công nợ".
- `getCustomer(customerId)` — whitelisted fields `{name, tag}` ONLY (**DROP `note`** — F3 injection vector).
- **`verifyPairingCode(oaUserId, orderCode)` (F2)** — **pair-flood gate FIRST** (oaUserId-keyed, exponential lockout) → validate regex → atomic tx FOR UPDATE → **uniform error "Mã không hợp lệ."** for not-found/linked/inactive → set `Customer.oaUserId` (invalidate prior session if re-pair, S1) → transition PAIRED → AuditLog `bot_pair`.
- `sanitizeToolOutput(output)` — strip injection patterns; whitelist fields; **drop note fields**.

### Non-functional

- All queries via shared `prisma` singleton.
- Real-time, NO cache (brainstorm rule).
- top-N caps (searchProducts 5, orders 10, debt 20) bound response size.

## Architecture — Pairing Transaction (F2 pair-flood + uniform error)

```mermaid
sequenceDiagram
    participant U as User
    participant D as Dispatcher (fast-path)
    participant P as pairing.ts
    participant RL as rate-limit / pair-flood gate
    participant DB as Prisma tx
    participant AL as AuditLog
    U->>D: "DH-1234"
    D->>P: verifyPairingCode(oaUserId, "DH-1234")
    P->>RL: checkPairFlood(oaUserId)  NOTE: FIRST, before any DB lookup
    alt locked-out (4th attempt /10min)
        RL-->>P: locked
        P-->>D: throw UNIFORM "Mã không hợp lệ." (+ AuditLog detail)
    else allowed
        P->>P: validate /^DH-\d{4,}$/
        P->>DB: BEGIN
        DB->>DB: SELECT id,customerId FROM "Order" WHERE code='DH-1234' FOR UPDATE
        alt not found OR Customer.active=false OR Customer.oaUserId already set (≠this)
            P->>AL: bot_pair FAILED {reason}  (internal only)
            P-->>D: throw UNIFORM "Mã không hợp lệ."
        else found + active + free
            DB->>DB: if Customer.oaUserId was set (re-pair): UPDATE old BotSession state=GUEST (invalidate prior, S1)
            DB->>DB: UPDATE "Customer" SET oaUserId WHERE id=customerId (unique guards race #12)
            DB->>DB: UPSERT "BotSession" state=PAIRED customerId
            P->>AL: bot_pair SUCCESS {oaUserId, customerId}
            DB-->>P: COMMIT
            RL-->>RL: recordSuccess(oaUserId)
            P-->>D: {success, customerName}
        end
    end
```

## Related Code Files

**Create:**

- `src/zalo-bot/tools/search-products.ts` — query + format.
- `src/zalo-bot/tools/get-active-orders.ts`.
- `src/zalo-bot/tools/get-outstanding-debt.ts` — **F1-debt: subtract Transaction INCOME**.
- `src/zalo-bot/tools/get-customer.ts` — `{name, tag}` only (DROP note).
- `src/zalo-bot/tools/sanitize-output.ts` — `sanitizeToolOutput` (injection defense; drop note fields).
- `src/zalo-bot/tools/tool-format.ts` — shared VN formatters (VND, date, status labels). REUSE `computeOrderTotals` from `src/lib/order-totals.ts`.
- `src/zalo-bot/state/pairing.ts` — `verifyPairingCode` atomic tx + pair-flood gate + uniform error + AuditLog.
- `src/zalo-bot/security/pair-flood.ts` — `checkPairFlood(oaUserId)` / `recordPairAttempt(oaUserId)` (in-memory Map; exponential lockout). (Owned here, not phase-06 — pairing needs it FIRST.)
- `src/zalo-bot/security/audit-bot.ts` — `writeBotAudit(action, meta)` wrapping existing `AuditLog` (userId=null, meta={oaUserId,...}).

**Modify:**

- `src/zalo-bot/llm/tool-registry.ts` (phase 04) — register real handlers into `TOOL_HANDLERS` (replace phase 04 stubs).

## Implementation Steps

1. `tools/sanitize-output.ts`: `sanitizeToolOutput` — recursive; strip instruction patterns + `<script>`/`javascript:`/`on\w+=`; whitelist SAFE_FIELDS (id,code,name,status,payment,createdAt,items,debt,remaining,stock,salePrice,unitName,tag). **REMOVE `note`/`address`/`phone` from whitelist** (DROP unless needed). Apply to ALL tool returns before Gemini sees them.
2. `tools/tool-format.ts`: `formatVND(n)`, `formatDateVN(d)`, `statusLabelVN(status)`. Import `computeOrderTotals` from `@/lib/order-totals`.
3. `tools/search-products.ts`:
   ```
   const movements = await prisma.inventoryMovement.groupBy({by:['productId'], _sum:{delta:true}});
   const stockMap = new Map(movements.map(m=>[m.productId, m._sum.delta ?? 0]));
   const products = await prisma.product.findMany({where:{active:true, name:{contains:query, mode:'insensitive'}}, select:{id,sku,name,salePrice,unit:{select:{name:true}}}, take: Math.min(topN,10)});
   return products.map(p => ({name:p.name, sku:p.sku, salePrice:p.salePrice, unitName:p.unit.name, stock: stockMap.get(p.id) ?? 0}));
   ```
   Return `{products, anomalyFlags: products.filter(stock<0)}` if any negative.
4. `tools/get-active-orders.ts`: PROCESSING, include items, orderBy date desc, take 10. Format summary.
5. **`tools/get-outstanding-debt.ts` (F1-debt FIXED)**:
   ```
   const orders = await prisma.order.findMany({where:{customerId, payment:'DEBT', status:{not:'CANCELLED'}}, include:{items:{select:{qty,price}}}, orderBy:{date:'desc'}});
   const orderIds = orders.map(o=>o.id);
   const payments = await prisma.transaction.aggregate({_sum:{amount}, where:{type:'INCOME', category:'Thu khách', refType:'Order', refId:{in:orderIds}}});
   // per-order payments (need per-order remaining) → groupBy:
   const perOrderPayments = await prisma.transaction.groupBy({by:['refId'], _sum:{amount:true}, where:{type:'INCOME', category:'Thu khách', refType:'Order', refId:{in:orderIds}}});
   const payMap = new Map(perOrderPayments.map(p=>[p.refId, p._sum.amount ?? 0]));
   const rows = orders.map(o => {
     const total = computeOrderTotals({items:o.items.map(i=>({qty:i.qty,price:i.price})), discount:o.discount, vatPct:o.vatPct}).total;
     const paid = payMap.get(o.id) ?? 0;
     return {code:o.code, date:o.date, total, paid, remaining: Math.max(0, total-paid), agingDays: daysSince(o.date)};
   }).filter(r => r.remaining > 0);  // drop fully-paid
   return {orders: rows, totalDebt: rows.reduce((s,r)=>s+r.remaining,0)};
   ```
   **NOTE**: `Transaction.refId` is `Int?` — match type (order.id is Int). `category` filter: confirm exact string "Thu khách" (see orders.functions.ts:49 / pos.functions.ts:107 where refType:"Order" is set — verify category literal in a quick grep before finalizing). **Divergence from CRM `reports.functions.ts` flagged in plan.md open Q #1.**
6. `tools/get-customer.ts`: `{name, tag}` ONLY — **no note** (F3). Apply sanitizeToolOutput.
7. `security/pair-flood.ts`: `Map<oaUserId, attempts:number, lockedUntil?:Date>`. `checkPairFlood`: if `lockedUntil>now` → throw; `recordPairAttempt`: push timestamp, on 3 fails in 10min → lockout (exponential: 30min, 2h, 24h).
8. `state/pairing.ts`: `verifyPairingCode(oaUserId, orderCode)`:
   - **`checkPairFlood(oaUserId)` FIRST** (throw if locked).
   - validate `/^DH-\d{4,}$/`.
   - `prisma.$transaction(async tx => {`
     - `const order = await tx.$queryRaw\`SELECT id,customerId FROM "Order" WHERE code=${orderCode} FOR UPDATE\``; → if none → recordPairAttempt + writeBotAudit({action:'bot_pair', meta:{result:'not_found'}}) → **throw UNIFORM `PairingError('Mã không hợp lệ.')`\*\*.
     - load Customer; if `!active` OR (`oaUserId` set AND `!== this oaUserId`) → recordPairAttempt + audit detail → **throw UNIFORM**.
     - if Customer.oaUserId was set to a DIFFERENT oaUserId being re-pointed (S1): update old BotSession→GUEST. (Decide policy: allow re-pair or block. Default block via uniform error unless admin unpair first — see phase-08 admin command.)
     - `tx.customer.update({where:{id:customerId}, data:{oaUserId}})`.
     - `tx.botSession.upsert({where:{oaUserId}, create:{oaUserId,state:'PAIRED',customerId}, update:{state:'PAIRED',customerId}})`.
     - `writeBotAudit({action:'bot_pair', meta:{result:'success', oaUserId, customerId}})` (AuditLog userId=null).
     - `})`.
   - catch P2002 (unique violation on Customer.oaUserId) → **throw UNIFORM** (race #12 handled).
9. `security/audit-bot.ts`: `writeBotAudit({action, meta})` → `prisma.auditLog.create({data:{action, userId:null, meta}})`. Reuse existing AuditLog schema (action string, meta Json).
10. Register handlers in `tool-registry.ts`: `search_products`, `get_active_orders`, `get_outstanding_debt`, `get_customer` → respective fns bound to `session.customerId`.
11. Unit tests per tool against test DB (or transactions rollback). Seed: 1 DEBT order + 1 partial Transaction(INCOME, "Thu khách", refType:Order, refId, amount). Assert remaining = total − paid.

## Todo Checklist

- [ ] searchProducts matches CRM UI price/stock (manual diff on 5 products)
- [ ] getActiveOrders excludes CANCELLED/DONE
- [ ] **getOutstandingDebt: order with partial Transaction INCOME → remaining = total − paid (NOT full total). Diff vs CRM UI noted as divergence (F1).**
- [ ] **getOutstandingDebt: fully-paid DEBT order (paid≥total) → excluded from result**
- [ ] **getOutstandingDebt: 0 debt → "không có công nợ"**
- [ ] getCustomer returns `{name, tag}` only (no note/address/phone)
- [ ] sanitizeToolOutput strips injection + drops note field
- [ ] **pair-flood: 4th attempt in 10min → locked + uniform error**
- [ ] **pairing: not-found / inactive / already-linked → SAME "Mã không hợp lệ." (no oracle)**
- [ ] pairing: valid code → PAIRED + oaUserId set + AuditLog bot_pair written
- [ ] pairing: race (parallel 2 oaUserId same code) → 1 success 1 uniform error
- [ ] no caching (real-time verify via 2 sequential calls after price change)

## Success Criteria

- searchProducts/getActiveOrders match CRM UI 100%.
- **getOutstandingDebt: order total−partial-payments formula verified vs seeded Transaction (F1-debt). Divergence from CRM `reports.functions.ts` documented for admin (plan.md open Q #1).**
- Pairing race: 2 concurrent `verifyPairingCode` on same orderCode → exactly 1 succeeds, other gets uniform error.
- **Enumeration test: attacker sending DH-0001..DH-9999 gets uniform error + pair-flood lockout after 3 — cannot distinguish not-found/linked/inactive.**
- Sanitizer drops note fields + strips injection payloads.

## Risk Assessment

| Risk                                                                    | L×I       | Mitigation                                                                                                        |
| ----------------------------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------- |
| **getOutstandingDebt formula wrong / category literal mismatch**        | Med×High  | Verify `category:"Thu khách"` literal via grep before build; unit test seeded order+payment. Flag CRM divergence. |
| **CRM UI shows different debt than bot (F1 divergence confuses admin)** | Med×Med   | Document in plan.md open Q; recommend follow-up to fix CRM `reports.functions.ts`.                                |
| Stale `total` field (discount/vat)                                      | Med×High  | Use `computeOrderTotals` (reuse, not reimplement).                                                                |
| Race #12 (2 oaUserId, 1 customer)                                       | Med×High  | `Customer.oaUserId @unique` + FOR UPDATE + P2002 → uniform error.                                                 |
| Injection via note/name fields                                          | High×High | **DROP note** (F3); sanitizeToolOutput; fenced outputs (phase 04).                                                |
| Pairing enumeration oracle (F2)                                         | High×High | **Uniform error** for all fail branches; pair-flood gate FIRST; detailed reason only in AuditLog.                 |
| Active=false customer still pairs                                       | Low×Med   | Explicit active check in tx.                                                                                      |

## Security Considerations

- customerId NEVER from LLM args — bound to `session.customerId` in handler signature.
- **F2 uniform error is load-bearing** — never leak which branch failed to user. AuditLog is the only place for detail.
- **DROP note fields (F3)** — note is free-text, prime injection vector. If a future need arises, sanitize + fence before returning.
- Sanitizer is load-bearing (injection defense) — unit test malicious payloads.
- Pair-flood gate MUST run before any DB lookup (else timing oracle on order existence).
- FOR UPDATE prevents race; unique constraint prevents duplicate pair.

## Next Steps

- → Phase 06 adds fail-close assertions inside EACH financial handler (assertPaired layer 3) + TOCTOU re-fetch/boundary test + PII redact chokepoint + allowlist fail-close + general rate-limit.

## Interfaces

**Consumes:** `prisma` singleton, `sessionService.transitionToPaired`, `BotSessionRow`, `computeOrderTotals` (`@/lib/order-totals`), existing `AuditLog`.
**Produces (registered into TOOL_HANDLERS):**

- `export async function searchProducts(args:{query:string; topN?:number}, session: BotSessionRow): Promise<{products: ProductResult[]; anomalyFlags?: ProductResult[]}>`
- `export async function getActiveOrders(args:{}, session: BotSessionRow): Promise<{orders: OrderSummary[]}>` (customerId from session.customerId)
- `export async function getOutstandingDebt(args:{}, session: BotSessionRow): Promise<{orders: DebtOrderSummary[]; totalDebt: number}>` — **F1-debt: each DebtOrderSummary = {code, date, total, paid, remaining, agingDays}**
- `export async function getCustomer(args:{}, session: BotSessionRow): Promise<{name:string; tag:string}>` (DROP note)
- `export async function verifyPairingCode(oaUserId: string, orderCode: string): Promise<{success:true; customerName:string} | never>` (throws uniform `PairingError`)
- `export class PairingError extends Error {}` (uniform message "Mã không hợp lệ.")
- `export function checkPairFlood(oaUserId: string): void` / `export function recordPairAttempt(oaUserId: string): void`
- `export function writeBotAudit(input: {action: string; meta: Record<string,unknown>}): Promise<void>`
- `export function sanitizeToolOutput(output: unknown): unknown`
