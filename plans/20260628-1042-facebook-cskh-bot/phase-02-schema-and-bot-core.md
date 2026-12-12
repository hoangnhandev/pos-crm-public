# Phase 02 — Schema & Bot Core (channel-agnostic)

## Context Links

- Overview: [plan.md](../plan.md)
- Design: `plans/reports/brainstormer-260628-1042-facebook-cskh-bot.md` §6 (3-state), §7 (tools), §8 (schema), §9 (module)
- Zalo design ref: `plans/reports/brainstormer-260627-2348-zalo-customer-care-bot.md` §6 (tools spec), §7 (adapter interface)
- Standards: `docs/code-standards.md` (money Int, exists query, AuditLog)
- Schema: `prisma/schema.prisma` (model `Customer` line 176)

## Overview

- Priority: P1
- Status: pending
- Effort: 11h
- Mô tả: Prisma migration thêm `Customer.facebookPsid` + `Customer.zaloId` (DRY). Implement core bot **KHÔNG phụ thuộc FB/Zalo**: 3-state resolver, pairing, Withly LLM client (tool calling), 5 tool defs + dispatch gate, system prompt VN, message chunker.

## Key Insights

- Core **channel-agnostic**: tham số `channelId: "facebook" | "zalo"`, `threadId`. KHÔNG import FB/Zalo SDK.
- 3-state = `GUEST | PAIRING | PAIRED`. Resolve qua lookup `Customer.{facebookPsid|zaloId}` by threadId.
- Tool gate **bảo mật cốt lõi**: tool PAIRED-only (`getCustomerByPhone`, `getActiveOrders`, `getOutstandingDebt`) KHÔNG expose cho GUEST → chống đoán SĐT (#1.1, #8.1, #8.5).
- **[R1-arch]** Withly tool-calling = kết quả probe phase-01. Nếu PASS → LLM function-calling path. Nếu FAIL → fallback **manual keyword→tool dispatch** (intent detect bằng keyword/system prompt, KHÔNG dùng LLM tool_calls). Document lựa chọn vào file này trước code.
- **[R8-sec / R7-sec] SĐT server-side ONLY**: tool `getCustomerByPhone` nhận args.phone, NHƯNG resolver dùng phone để query Prisma server-side → trả **DTO không raw SĐT** (`{customerId, name, tag}`). LLM KHÔNG bao giờ thấy raw SĐT trong messages — raw SĐT không đưa vào LLM request body. Privacy story: "Withly = data processor cho customer order data (không PII truyền ra ngoài)".
- **[R1-sec]** `normalizePhone(raw)` trả `string` (KHÔNG `string|null`) — verified `src/lib/phone.ts:5`. DÙNG `validatePhone(raw)` (trả warning string|null) để reject SĐT rác/rỗng TRƯỚC query. KHÔNG query `WHERE phone=""` (match hàng loạt khách default empty phone).
- **[R10-arch]** Schema verified `prisma/schema.prisma`: `OrderStatus` = `PROCESSING | DONE | CANCELLED` (KHÔNG có SHIPPED). `Order.payment: PaymentStatus` = `PAID | DEBT` (tách `paymentMethod: CASH|TRANSFER`). `getActiveOrders` scope = PROCESSING only; `getOutstandingDebt` = `payment=DEBT`.
- Catalog nhỏ → stuff vào system prompt (giảm tool-call thừa). Threshold: >50 SP thì KHÔNG stuff all (#4.3) — check count lúc runtime.
- Money `Int` VND. Tồn = `SUM(InventoryMovement.delta)` compute-on-read.

## Requirements

### Functional

- F1: Prisma migration thêm 2 cột `Customer.facebookPsid String? @unique` + `Customer.zaloId String? @unique` + `@@index([facebookPsid])`.
- F2: `bot/state/user-state.ts` — resolve state từ `(channelId, threadId)` → `GUEST | PAIRING | PAIRED` + `customerId?`.
- F3: **[R1-sec / R3-sec]** `bot/state/pairing.ts` — `pairByPhone` LUÔN `validatePhone(raw)` trước query (reject rác/rỗng → `not_found`, KHÔNG hit DB); query `WHERE phone=normalizedPhone AND phone != ""`; match 0 → `not_found`, match >1 → `duplicate` (#9.1), match 1 + `active=true` → idempotent save `facebookPsid`/`zaloId`. **[R3-sec] Rate-limit pairing** per PSID: max `FB_PAIRING_RATE_LIMIT` (default 3) attempt / 15p, log AuditLog khi fail liên tục.
- F4: `bot/llm/withly.client.ts` — call Withly `/chat/completions` với tools, loop tool_calls → dispatch → final reply. **[R1-arch]** Chỉ enable tool-calling path nếu probe phase-01 PASS; ngược lại export `runLlmTurnFallback` (manual intent→tool).
- F5: `bot/llm/tools.ts` — 5 tool defs (OpenAI format) + dispatch gate theo state.
- F6: `bot/llm/prompt.ts` — system prompt VN, cấm bịa số, role CSKH NoelFoods. **[R8-sec]** System prompt KHÔNG nhắc raw SĐT; chỉ dùng customerId đã resolve.
- F7: `bot/tools/*.ts` — 5 tool impl (Prisma read-only): `search-products`, `get-faq`, `get-customer-by-phone`, `get-active-orders`, `get-outstanding-debt`. **[R8-sec]** `get-customer-by-phone` trả **DTO không raw phone** (`{customerId, name, tag}`); **[R10-arch]** `get-active-orders` WHERE `status=PROCESSING`; `get-outstanding-debt` WHERE `payment=DEBT` (PaymentStatus, KHÔNG phải paymentMethod).
- F8: `bot/messaging/chunk.ts` — split text ≤2000 char theo ranh giới an toàn (newline/space).

### Non-functional

- Mỗi file <200 dòng. Tool impl đọc Prisma real-time, KHÔNG cache. Tool error → throw → bot bắt → trả "không truy cập được" KHÔNG silent sai số (#7.2). **[R8-sec]** Raw SĐT KHÔNG bao giờ rời server (không vào LLM request body, không log — mask tại sink phase-04).

## Interfaces

**Consumes:**

- `src/bot/channel-adapter.ts` (`InboundMessage`, phase 01).
- `src/bot/config.ts` (`botConfig.llm*`, phase 01).
- `src/server/db.server.ts` (Prisma client).
- `src/server/customer-service.server.ts` (`normalizePhone` — confirm signature trước dùng; nếu chưa export thì phase này thêm export).
- Prisma models: `Customer`, `Product`, `InventoryMovement`, `Order`, `OrderItem`.

**Produces:**

- `bot/state/user-state.ts`:
  ```typescript
  export type UserState = "GUEST" | "PAIRING" | "PAIRED";
  export interface ResolvedUser {
    state: UserState;
    customerId: number | null;
  }
  export async function resolveUser(channelId: ChannelId, threadId: string): Promise<ResolvedUser>;
  // in-memory PAIRING session: Map<`${channelId}:${threadId}`, {expiresAt}>
  export function setPairing(channelId, threadId): void;
  export function clearPairing(channelId, threadId): void;
  ```
- `bot/state/pairing.ts`:
  ```typescript
  export type PairResult =
    | { ok: true; customerId: number }
    | { ok: false; reason: "not_found" | "duplicate" | "inactive" | "rate_limited" };
  export async function pairByPhone(channelId, threadId, rawPhone: string): Promise<PairResult>;
  // [R1-sec] rawPhone → validatePhone(raw) trước query; invalid/empty → not_found
  //          query WHERE phone=normalizedPhone AND phone != "" AND active=true
  //          length 0 → not_found; >1 → duplicate (#9.1); 1 → idempotent save
  // [R3-sec] Rate-limit: checkPairingRate(psid) ≤ FB_PAIRING_RATE_LIMIT/15p; over → rate_limited + AuditLog
  // idempotent: nếu Customer đã có channelId → return ok (không re-save) — #7.4
  ```
- `bot/llm/withly.client.ts`:
  ```typescript
  export interface LlmTurnInput {
    systemPrompt: string;
    messages: ChatMsg[];
    tools: ToolDef[];
  }
  export async function runLlmTurn(
    input: LlmTurnInput,
  ): Promise<{ reply: string | null; toolCalls: ToolCall[] }>;
  // loop tối đa N tool rounds (config, default 5)
  ```
- `bot/llm/tools.ts`:
  ```typescript
  export function getToolsForState(state: UserState): ToolDef[]; // GUEST: 2 tools; PAIRED: 5
  export async function dispatchTool(name: string, args: unknown, ctx: ToolCtx): Promise<unknown>;
  // ctx = { customerId, channelId, threadId } — gate kiểm tra state trước run
  ```
- `bot/messaging/chunk.ts`:
  ```typescript
  export function chunkText(text: string, max = 2000): string[];
  ```

## Architecture

### Data flow (per inbound message — phase 04 wire đầy đủ, phase 02 chỉ core fn)

```
InboundMessage {channelId, threadId, text}
  → resolveUser(channelId, threadId) → ResolvedUser
  → getToolsForState(state) → ToolDef[]
  → runLlmTurn(systemPrompt + history + tools)
       ↳ if tool_calls → dispatchTool(name, args, ctx) → feed result back → loop
  → reply string → chunkText → string[]
```

### 3-state resolve logic

```
1. Customer WHERE facebookPsid=threadId (hoặc zaloId) AND active=true → PAIRED + customerId
2. Else if in-memory PAIRING session còn hạn → PAIRING
3. Else → GUEST
```

### Pairing flow (idempotent, #7.4) — [R1-sec] phone validate + empty guard

```
pairByPhone(channelId, threadId, rawPhone):
  // [R3-sec] rate-limit pairing per PSID
  if !checkPairingRate(threadId, FB_PAIRING_RATE_LIMIT, 15min):
    logAudit({action:"bot.pair_rate_limited", meta:{channelId, psidHash}})
    return {ok:false, reason:"rate_limited"}

  // [R1-sec] validate TRƯỚC query — KHÔNG hit DB với phone rỗng/rác
  phone = normalizePhone(rawPhone)   // returns string (src/lib/phone.ts:5)
  if phone === "" || validatePhone(phone) !== null:   // validatePhone returns warning|null
    return {ok:false, reason:"not_found"}

  // [R1-sec] filter phone != "" chống match khách default empty phone
  customers = Customer.findMany({
    where: { phone: phone, phone: { not: "" }, active: true }   // parameterized, KHÔNG string interp
  })
  if customers.length === 0 → return {ok:false, reason:"not_found"}
  if customers.length > 1 → return {ok:false, reason:"duplicate"}   // #9.1 — KHÔNG leak cả 2
  c = customers[0]
  if c.{channelId}Id && c.{channelId}Id !== threadId → return {ok:false, reason:"not_found"}   // đã pair PSID khác — an toàn
  if c.{channelId}Id === threadId → return {ok:true, customerId:c.id}   // idempotent
  else → $transaction: UPDATE Customer SET {channelId}Id=threadId WHERE id=c.id AND {channelId}Id IS NULL
         catch unique violation → ok (race, #9.2) hoặc not_found
  logAudit({action:"bot.pair", entity:"Customer", entityId:c.id, meta:{channelId, psidHash}})
  return {ok:true, customerId:c.id}
```

## Related Code Files

### Modify

- `prisma/schema.prisma` — `Customer` thêm 2 cột + index.
- `src/server/customer-service.server.ts` — export `normalizePhone` nếu chưa (grep confirm).

### Create

- `prisma/migrations/<ts>_add_customer_channel_ids/migration.sql` (qua `bun run db:migrate:dev`).
- `src/bot/state/user-state.ts`
- `src/bot/state/pairing.ts`
- `src/bot/llm/withly.client.ts`
- `src/bot/llm/tools.ts`
- `src/bot/llm/prompt.ts`
- `src/bot/tools/search-products.ts`
- `src/bot/tools/get-faq.ts`
- `src/bot/tools/get-customer-by-phone.ts`
- `src/bot/tools/get-active-orders.ts`
- `src/bot/tools/get-outstanding-debt.ts`
- `src/bot/messaging/chunk.ts`

### Delete

- (không)

## Implementation Steps

1. **Schema**: Edit `prisma/schema.prisma` `Customer` thêm:
   ```prisma
   facebookPsid String? @unique   // FB Page-Scoped ID (opaque, pair 1 lần)
   zaloId       String? @unique   // (DRY cho Zalo bot sau)
   @@index([facebookPsid])
   ```
   Chạy `source .env && bun run db:migrate:dev --name add_customer_channel_ids`.
2. **customer-service**: **[R1-sec]** `normalizePhone` đã export `string` (KHÔNG `string|null`) — `src/lib/phone.ts:5`. `validatePhone(phone): string|null` cũng đã có (`:12`). Reuse cả 2, KHÔNG refactor signature (anti-break customer-service hiện tại).
3. **user-state.ts**: implement resolveUser + in-memory PAIRING Map với TTL (setTimeout clear hoặc lazy check expiresAt).
4. **pairing.ts**: **[R1-sec]** implement `pairByPhone` per pseudocode Architecture (validate trước query, `phone != ""` filter, parameterized Prisma). **[R3-sec]** thêm `checkPairingRate(threadId, limit, windowMs)` — sliding window Map<psid, timestamps[]>, reject over limit, AuditLog khi fail liên tục. Idempotent save `$transaction WHERE {channelId}Id IS NULL`.
5. **prompt.ts**: system prompt VN. Bao gồm: role CSKH NoelFoods, cấm bịa giá/tồn/nợ (phải gọi tool), KHÔNG trả data cá nhân khi chưa pair, catalog SP stuff (nếu Product.count() ≤ threshold). **[R8-sec]** KHÔNG nhắc raw SĐT trong system prompt; chỉ reference customerId đã resolve. Lấy catalog qua `product-service` read.
6. **tools/\*.ts** (5 file, mỗi file 1 tool):
   - `search-products.ts`: `Product WHERE name ILIKE %q% AND active=true` + `SUM(InventoryMovement.delta)` per product. Return `[{name, sku, salePrice, stock}]`.
   - `get-faq.ts`: const map (giờ giao, khu vực, bảo quản, đổi trả) — placeholder, chủ kho fill sau.
   - `get-customer-by-phone.ts`: **[R8-sec]** resolve phone→customerId server-side qua Prisma query (KHÔNG truyền raw phone vào LLM output); trả **DTO không raw phone** `{customerId, name, tag}`. ctx.customerId được trust (đã pair), args.phone bị ignore nếu truyền (anti-guessing #8.5).
   - `get-active-orders.ts`: **[R10-arch]** `Order WHERE customerId AND status=PROCESSING` (OrderStatus enum = PROCESSING|DONE|CANCELLED, KHÔNG có SHIPPED) + `OrderItem` (DH-NNNN code, items, total). Scope: chỉ PROCESSING (#12.2); DONE/CANCELLED loại trừ.
   - `get-outstanding-debt.ts`: **[R10-arch]** `Order WHERE customerId AND payment=DEBT` (`Order.payment: PaymentStatus` = PAID|DEBT, KHÔNG nhầm với `paymentMethod: CASH|TRANSFER`) + aging. Return tổng nợ VND Int.
7. **tools.ts**: `getToolsForState` (GUEST = search-products + get-faq; PAIRED = +3 tools). `dispatchTool` switch + gate check state trong ctx.
8. **withly.client.ts**: **[R1-arch]** Nếu probe phase-01 PASS → fetch `${LLM_BASE_URL}/chat/completions` `{model, messages, tools}`. Parse `choices[0].message`. Loop nếu `tool_calls` (max 5 rounds): dispatch → append `tool` role message → recall. Return final `content`. **[R8-sec]** Trước send: đảm bảo history KHÔNG chứa raw SĐT (DTO-only). Nếu probe FAIL → export `runLlmTurnFallback` dispatch tool bằng keyword/system-prompt intent (KHÔNG dùng LLM tool_calls).
9. **chunk.ts**: split text ≤2000 char ưu tiên `\n\n` → `\n` → space. KHONG cắt giữa từ.
10. `bunx tsc --noEmit` exit 0. Unit smoke mỗi tool với test DB (nếu có).

## Todo List

- [ ] Prisma migration `add_customer_channel_ids` chạy OK
- [ ] **[R1-arch]** Chốt Withly tool-calling path (probe PASS) hoặc fallback manual dispatch
- [ ] **[R1-sec]** Reuse `normalizePhone` + `validatePhone` từ `src/lib/phone.ts` (KHÔNG refactor signature)
- [ ] `bot/state/user-state.ts` resolveUser + PAIRING TTL
- [ ] `bot/state/pairing.ts` **[R1-sec] validate+empty guard** + **[R3-sec] rate-limit** + idempotent + audit
- [ ] `bot/llm/prompt.ts` system prompt VN + catalog stuff + **[R8-sec] no raw phone**
- [ ] 5 tool impl trong `bot/tools/` **[R8-sec] DTO no raw phone** + **[R10-arch] đúng enum field**
- [ ] `bot/llm/tools.ts` gate theo state
- [ ] `bot/llm/withly.client.ts` tool-calling loop (hoặc fallback)
- [ ] `bot/messaging/chunk.ts`
- [ ] `bunx tsc --noEmit` exit 0

## Success Criteria

- [ ] Migration apply clean, `Customer.facebookPsid` + `zaloId` có `@unique` + index.
- [ ] `resolveUser("facebook","new_psid")` → `{state:"GUEST"}`; sau `pairByPhone` → `{state:"PAIRED", customerId}`.
- [ ] `getToolsForState("GUEST")` trả 2 tool (KHÔNG có customer/orders/debt); `"PAIRED"` trả 5.
- [ ] `dispatchTool("getCustomerByPhone", {}, {state:"GUEST"})` → throw/reject (gate chặn, #8.1).
- [ ] `pairByPhone` idempotent: gọi 2 lần cùng PSID → return ok, KHÔNG duplicate update (#7.4).
- [ ] `pairByPhone` với SĐT trùng 2 Customer → return `duplicate`, KHÔNG leak (#9.1).
- [ ] **[R1-sec]** `pairByPhone("", threadId)` → `not_found` (KHÔNG query `WHERE phone=""`); `pairByPhone("abc", ...)` → `not_found` (validatePhone reject).
- [ ] **[R1-sec]** `pairByPhone("0901234567", ...)` khi DB có customer `phone=""` → KHÔNG match customer rỗng (filter `phone != ""`).
- [ ] **[R3-sec]** Pair 4 lần fail liên tiếp cùng PSID trong 15p → lần 4 return `rate_limited` + AuditLog.
- [ ] **[R8-sec]** Tool `getCustomerByPhone` output KHÔNG chứa raw SĐT (chỉ `{customerId, name, tag}`); LLM request body KHÔNG có raw phone.
- [ ] **[R10-arch]** `getActiveOrders` WHERE `status=PROCESSING` (loại DONE/CANCELLED); `getOutstandingDebt` WHERE `payment=DEBT` (PaymentStatus, KHÔNG paymentMethod).
- [ ] `runLlmTurn` (hoặc `runLlmTurnFallback`) với mock tool_call → dispatch → final reply đúng.
- [ ] `chunkText(string 5000 char)` → 3 đoạn ≤2000 mỗi đoạn.
- [ ] Tool DB-fail → throw (KHÔNG return fake number, #7.2).

## Risk Assessment

| Scenario #   | Risk                                                                                                                                                                       | Sev          | Mitigation                                                                                                                                                                          |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1-sec**   | `normalizePhone` divergence (plan cũ assume `string\|null`, thật là `string`) → query `WHERE phone=""` match hàng loạt khách default empty → pair nhầm customer ngẫu nhiên | **Critical** | `validatePhone` reject rác/rỗng TRƯỚC query; filter `phone != ""`; không rely trên `normalizePhone` trả null                                                                        |
| **R3-sec**   | Mạo danh SĐT khách B (attacker biết SĐT nạn nhân) → pair vĩnh viễn xem đơn/nợ B                                                                                            | **Critical** | Rate-limit pairing 3/15p per PSID; AuditLog fail spike; OTP SMS = phase sau (out of scope MVP, document rõ); admin revoke = `UPDATE Customer SET facebookPsid=NULL` (phase-06 note) |
| **R8-sec**   | "No data stored" FALSE: PSID persist + SĐT user-provided → Withly LLM (external) = perjury App Review                                                                      | **Critical** | SĐT server-side only; LLM nhận DTO không raw phone; khai báo Withly = data processor; privacy story update phase-06                                                                 |
| #2.5         | Prompt injection leak PII qua tool                                                                                                                                         | **Critical** | System prompt cứng + tool-gate dispatch (KHÔNG expose tool customer GUEST) + KHÔNG trust args phone (dùng ctx.customerId)                                                           |
| #8.1         | Guest gọi tool PAIRED-only qua injection                                                                                                                                   | **Critical** | `dispatchTool` check `ctx.state === "PAIRED"` trước run; reject nếu không thoả                                                                                                      |
| #8.5         | Khách A biết SĐT khách B → pair → xem đơn B                                                                                                                                | **Critical** | Inherent SĐT-only (R3-sec mitigate rate-limit + audit, KHÔNG triệt tiêu); document risk; OTP phase sau                                                                              |
| #7.2         | DB down → tool silent trả sai số                                                                                                                                           | **Critical** | Tool throw error → bot catch → reply "không truy cập được dữ liệu" KHÔNG bịa                                                                                                        |
| **R10-arch** | Tool scope sai field (`status=SHIPPED` không tồn tại; nhầm `payment` vs `paymentMethod`) → bot trả 0 sai                                                                   | High         | Schema verified: `OrderStatus={PROCESSING,DONE,CANCELLED}`, `PaymentStatus={PAID,DEBT}`. Scope rõ trong tool desc                                                                   |
| **R13-arch** | `needsPairing` regex false-positive ("đơn giá", "nợ gì") → trigger pair sai                                                                                                | Medium       | Tighten regex + context (xử lý phase-04); hoặc LLM quyết định intent nếu probe PASS                                                                                                 |
| #9.1         | 2 Customer cùng SĐT → leak cả 2                                                                                                                                            | High         | `pairByPhone` return `duplicate` khi >1 match, KHÔNG select; bot hỏi khách liên hệ admin                                                                                            |
| #7.4         | Partial pairing (DB save OK, send fail)                                                                                                                                    | High         | Idempotent: check đã pair trước save; Send API fail không rollback DB (khách gửi lại → vẫn PAIRED)                                                                                  |
| #4.3         | Catalog >50 SP → stuff phình token                                                                                                                                         | Medium       | Runtime check `Product.count()`; nếu > threshold → KHÔNG stuff, chỉ `searchProducts` tool                                                                                           |
| #12.2        | `getActiveOrders` trả CANCELLED nhầm                                                                                                                                       | Medium       | WHERE `status=PROCESSING` only; tool desc ghi rõ scope                                                                                                                              |

## Security Considerations

- **Tool gate là tuyến phòng chính**: state check trong `dispatchTool`, KHÔNG tin tool list từ LLM (LLM có thể request tool sai).
- `getCustomerByPhone` args `phone` **bị bỏ qua** — luôn dùng `ctx.customerId` đã resolve qua PSID persisted (chống guest đoán SĐT #8.5). **[R8-sec]** Output = DTO không raw phone.
- **[R1-sec]** `normalizePhone(raw): string` + `validatePhone(raw): string|null` đã có sẵn `src/lib/phone.ts`. Pairing: validatePhone reject rác/rỗng trước query; filter `phone != ""` trong WHERE.
- **[R3-sec]** Rate-limit pairing per PSID (sliding window). AuditLog pair + fail spike. Document SĐT-only risk rõ; OTP phase sau.
- **[R8-sec]** Raw SĐT KHÔNG rời server: không vào LLM messages, không log (mask phase-04), không vào Sentry breadcrumb. Withly = data processor (khai báo App Review).
- `logAudit` khi pair: `meta.psidHash = sha256(psid).slice(0,8)` KHÔNG log raw SĐT (#11.2).
- `$transaction` với `WHERE facebookPsid IS NULL` = optimistic lock chống race (#9.2, #3.2).
- `active=true` check khi resolve + pair — soft-deleted customer không pair được (#9.3).
- Withly API key không leak vào error message trả khách.

## Next Steps

- Phase 03: webhook Server Route + FB adapter (impl `ChannelAdapter`) + Send API.
- Phase 04: wire `processMessage` (webhook → adapter → core + convo memory).
