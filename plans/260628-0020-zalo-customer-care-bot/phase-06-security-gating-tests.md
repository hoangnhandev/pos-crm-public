# Phase 06 — Security layer (fail-close gating, boundary tests CI, redact, allowlist, rate-limit)

## Context Links

- Report: `predict-260628-0007-zalo-customer-care-bot.md` (fail-close rec #4, PII redact, ops #7)
- Scenario: `scenario-260627-2352` #33 (Critical), #2/#3/#15/#32 (allowlist/rate-limit)
- Phase 04: `executeToolSafely` revalidation + defang + fenced outputs + price-gate; Phase 05: handlers + sanitizer + pair-flood + AuditLog
- **Red-team**: S2 (TOCTOU), S4 (allowlist fail-close), S5 (redact prefixes + mask debt + chokepoint), M7 (AuditLog)

## Overview

- **Priority**: P1
- **Status**: pending
- **Effort**: 4h
  Harden defense-in-depth. **In-handler fail-close assertions** (layer 3). **TOCTOU re-fetch/boundary test** (S2). Boundary tests in CI proving GUEST cannot execute financial tools. **Allowlist fail-close: empty=block-ALL+alert (S4)**. **`redact()` chokepoint: +84/84/0 prefixes + mask debt default + applied to BOTH console AND BotMessageLog (S5)**. General rate-limit per oaUserId. AuditLog bot events (M7, helper from phase 05).

## Key Insights

- Boundary test #33 is the single most important CI gate: GUEST session → any financial tool call → MUST throw. If this test fails, ship is blocked.
- Layer model: (1) system prompt [weak], (2) executeToolSafely revalidation [phase 04], (3) in-handler assert [THIS phase], (4) customerId session-bound [phase 05], (5) redact chokepoint [THIS phase].
- **S2 TOCTOU**: session read at dispatch-time vs handler-execution-time can diverge (user unpaired mid-handler). Fix: in-handler assert re-fetches session inside the SAME tx OR boundary-test proves the assert catches a state-flip-mid-handler.
- **S4 allowlist fail-close**: empty/unset allowlist = BLOCK ALL (incl. no reply) + alert admin. Do NOT default-allow. Require ≥1 seeded oaUserId. Prevents misconfigured deploy leaking bot to public.
- Allowlist policy: off-list oaUserId → silent block + log (reduce info-leak per scenario #2). Default `ZALO_BOT_OFFLIST_BLOCK=silent`.
- **S5 redact()**: phone prefixes +84/84/0 followed by 9-10 digits → mask; **debt/VND amounts masked by DEFAULT** (`redactMaskAmount=true`, opt-out env `REDACT_MASK_AMOUNT=false`); single chokepoint applied to EVERY console.\* arg AND every `BotMessageLog.contentRedacted` write.
- Rate-limit: per-oaUserId token bucket — burst (scenario #11/#15/#18), daily cap. (Pair-flood owned phase-05.)

## Requirements

### Functional

- Every financial tool handler STARTS with: `assertPaired(session)` (layer 3). **TOCTOU (S2)**: `assertPaired` re-fetches `BotSession` fresh from DB inside the handler tx (NOT trust dispatch-time snapshot); if `state!==PAIRED || !customerId` → throw `GatingError('PAIRING_REQUIRED')`. (searchProducts exempt — GUEST-allowed.)
- Boundary test suite (CI): construct GUEST session → call each financial handler → expect throw. Construct PAIRED session → **flip state to GUEST mid-handler** → expect throw + zero DB query leak.
- **`redact(input)` chokepoint (S5)**: mask phone (+84/84/0 prefixes), address, **debt/amounts masked by default**. Applied to: (a) every `redactLogger.*` arg (console), (b) every `BotMessageLog.contentRedacted` write. NO other code path writes raw content to logs/DB.
- **Allowlist fail-close (S4)**: `checkAllowlist(oaUserId)` → if allowlist empty/unset → **block ALL + log + `notifyAdmin` alert** (no reply). If set and oaUserId off-list → silent drop. Require ≥1 seeded at boot (assert).
- RateLimiter: token bucket per oaUserId (8 msg/min, 100/day); burst → queue or warm reject.
- AuditLog (M7): reuse `writeBotAudit` (phase 05) for `bot_pair`/`bot_lookup`/`bot_block_offlist`/`bot_rate_limited` events.
- `BotMessageLog` writes use redacted content only (via redact chokepoint).

### Non-functional

- Boundary tests run in CI (phase 08 wires; this phase writes tests).
- No raw PII in stdout/log files (grep test: no phone patterns, no VND amounts in logs after a run with phone+debt input).
- Allowlist hot-reload from env or config file (no restart to add a oaUserId).
- **`redact()` is the ONLY content-to-log/DB transform** — grep: no `console.log(rawContent)` / no `botMessageLog.create({contentRedacted: raw})` bypassing redact.

## Architecture — Defense Layers

```mermaid
flowchart TD
    IN[inbound] --> ALLOW{allowlist set + oaUserId in?}
    ALLOW|empty/unset S4| BLOCKALL[block ALL + alert admin + no reply]
    ALLOW|off-list| DROP[silent drop + AuditLog bot_block_offlist]
    ALLOW|on-list| RL{rate-limit?}
    RL|over| QUEUE[queue or warm reject + AuditLog bot_rate_limited]
    RL|ok| DISP[dispatcher]
    DISP --> EXEC[executeToolSafely L2 revalidate]
    EXEC --> H[handler]
    H --> ASSERT{assertPaired: re-fetch session fresh in tx, S2 TOCTOU}
    ASSERT|no| THROW[throw PAIRING_REQUIRED]
    ASSERT|yes| QUERY[query bound session.customerId L4]
    QUERY --> SAN[sanitize output + fence]
    SAN --> LOG[redactLogger L5 — masks phone/amount/address]
    LOG --> DBL[BotMessageLog.contentRedacted via redact chokepoint]
```

## Related Code Files

**Create:**

- `src/zalo-bot/security/tool-gating.ts` — `assertPaired(session)` helper; **re-fetches session fresh** (S2 TOCTOU); `GatingError`.
- `src/zalo-bot/security/allowlist.ts` — `checkAllowlist(oaUserId)`, hot-reload, **fail-close empty=block-all+alert (S4)**, boot-assert ≥1 seeded.
- `src/zalo-bot/security/rate-limit.ts` — token bucket + daily cap (in-memory Map). (pair-flood owned phase-05.)
- `src/zalo-bot/security/redact-logger.ts` — `redact(input)` **chokepoint** (+84/84/0 prefixes, mask debt default) + structured logger wrapper; `redactLogger.info/warn/error`.
- `src/zalo-bot/security/__tests__/boundary-guest.test.ts` — GUEST → financial tools throw.
- `src/zalo-bot/security/__tests__/boundary-toctou.test.ts` — **PAIRED→flip to GUEST mid-handler → throw + 0 query leak (S2)**.
- `src/zalo-bot/security/__tests__/boundary-paired-mismatch.test.ts` — tampered customerId → throw.
- `src/zalo-bot/security/__tests__/redact.test.ts` — phone (+84/84/0)/amount/address masked.
- `src/zalo-bot/security/__tests__/allowlist-fail-close.test.ts` — empty/unset → block-all + alert.
- `src/zalo-bot/security/__tests__/rate-limit.test.ts` — burst blocked.

**Modify:**

- `src/zalo-bot/tools/get-active-orders.ts` (and 2 other financial tools) — prepend `assertPaired(session)`.
- `src/zalo-bot/llm/dispatcher.ts` — wire allowlist(fail-close) + rate-limit at entry; replace console.\* with redactLogger; **all BotMessageLog writes via redact**.
- All `src/zalo-bot/**` log calls → redactLogger.

## Implementation Steps

1. `security/tool-gating.ts`:
   ```
   export class GatingError extends Error { code: 'PAIRING_REQUIRED'|'RATE_LIMITED'|'OFFLIST'|'ALLOWLIST_EMPTY'; }
   // S2 TOCTOU: re-fetch fresh session, do NOT trust dispatch-time snapshot
   export async function assertPaired(oaUserId: string, tx?): Promise<void> {
     const fresh = await (tx ?? prisma).botSession.findUnique({where:{oaUserId}});
     if (!fresh || fresh.state!=='PAIRED' || !fresh.customerId) throw new GatingError('PAIRING_REQUIRED');
   }
   ```
2. Prepend `await assertPaired(session.oaUserId)` to: get-active-orders, get-outstanding-debt, get-customer. (searchProducts unchanged.)
3. `security/redact-logger.ts`:
   - `redact(str)`: mask `/(\+?84|0)\d{9,10}/g`→`[phone]`; **mask VND amounts `/(\d{1,3}(?:[.,]\d{3})+|\d{4,7})\s*(đ|vnd|k|nghìn|ngàn)?/gi`→`[amount]` BY DEFAULT** (opt-out via `REDACT_MASK_AMOUNT=false`); truncate address>40 → `[addr]`; replace note → `[note]`.
   - console/structured wrapper: EVERY string arg run through redact.
   - **`botMessageLog.contentRedacted` writes MUST call redact()** — assert no other path constructs BotMessageLog.
4. `security/allowlist.ts`: read `ZALO_BOT_ALLOWLIST` (csv) at boot; **boot-assert ≥1 entry else throw + notifyAdmin**; **`checkAllowlist`: if list empty/unset → return false + `notifyAdmin('ALLOWLIST_EMPTY — blocking ALL')` (S4 fail-close)**; off-list → false (silent). Watch file mtime for hot-reload.
5. `security/rate-limit.ts`: `Map<oaUserId,{tokens,lastRefill,dailyCount,dailyDate}>`. `checkRate(oaUserId)` → `{allowed, reason}`. Refill 1/7.5s (8/min), burst 8, daily 100.
6. `dispatcher.ts`: on inbound → `const allow=checkAllowlist(oaUserId); if(!allow){ writeBotAudit({action:'bot_block_offlist',meta:{oaUserId, reason: allowlistEmpty?'empty':'offlist'}}); if(allowlistEmpty) notifyAdmin(...); return; }` → `const rl=checkRate(oaUserId); if(!rl.allowed){ writeBotAudit({action:'bot_rate_limited',...}); queue or warm msg; return; }` → continue.
7. Replace all `console.log/error` in zalo-bot with `redactLogger`. Grep-verify `console.` absent in `src/zalo-bot/**`.
8. `BotMessageLog` write helper `logBotMessage({oaUserId, direction, msgId, content, toolCalled, errorFlag})` that applies `redact(content)` — ONLY entry point.
9. Write 6 test files. Boundary tests construct sessions directly (no Gemini) and call handlers — deterministic. TOCTOU test: call handler, mid-async flip session.state→GUEST, assert throw.
10. Add npm script `test:zalo-bot` running vitest/jest on `src/zalo-bot/**/__tests__`.

## Todo Checklist

- [ ] **assertPaired re-fetches fresh session (S2 TOCTOU) in all 3 financial handlers**
- [ ] boundary-guest: all financial tools throw on GUEST (CI green)
- [ ] **boundary-toctou: PAIRED→GUEST mid-handler → throw + 0 query (S2)**
- [ ] boundary-paired-mismatch: tampered customerId throws
- [ ] **redact masks phone (+84/84/0)/amount(default)/address (S5)**
- [ ] **redact is chokepoint: grep no `console.log(raw)` / no `botMessageLog.create` bypassing redact (S5)**
- [ ] **allowlist fail-close: empty/unset → block ALL + alert (S4); off-list → silent drop**
- [ ] **allowlist boot-assert ≥1 seeded**
- [ ] rate-limit: 9th msg/min → blocked
- [ ] AuditLog: bot_block_offlist / bot_rate_limited written (M7)
- [ ] all zalo-bot logs via redactLogger (grep: no `console.` in src/zalo-bot)

## Success Criteria

- **Boundary test #33 green in CI**: GUEST session calling financial tools → throw before any DB query.
- **TOCTOU test green (S2)**: flip state mid-handler → throw, no leak.
- Sample log after a run with phone+debt input → `grep -E '(\+?84|0)\d{9}' logs` AND `grep -E '\d{1,3}([.,]\d{3})+\s*đ' logs` → 0 matches.
- **Empty `ZALO_BOT_ALLOWLIST` → 0 replies + admin alert (S4 fail-close verified).**
- Off-list oaUserId → 0 replies (allowlist works).
- **`BotMessageLog.contentRedacted` column never contains raw phone/amount (DB grep).**

## Risk Assessment

| Risk                                                  | L×I           | Mitigation                                                                                              |
| ----------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------- |
| Gating bypass (future handler forgets assert)         | Med×Critical  | Boundary test enumerates ALL handlers in TOOL_HANDLERS — new handler without assert fails CI.           |
| **TOCTOU: state flips between assert and query (S2)** | Med×High      | assertPaired re-fetches inside handler; boundary-toctou test proves catch.                              |
| **Allowlist misconfigured empty → public leak (S4)**  | High×Critical | Fail-close empty=block-all+alert; boot-assert ≥1.                                                       |
| Allowlist false-reject (legit blocked)                | Low×Med       | Hot-reload; log reason; admin adds instantly.                                                           |
| **Redact bypass (new log path writes raw) (S5)**      | Med×High      | Single `logBotMessage`/`redactLogger` chokepoint; grep-enforce no console./no raw BotMessageLog.create. |
| Redact incomplete (new PII field)                     | Med×Med       | Whitelist approach; amount mask default-on.                                                             |

## Security Considerations

- This phase IS the security phase. Layer 3 (in-handler assert, **re-fetch fresh — S2**) is redundant by design.
- **S4 fail-close allowlist** is load-bearing against misconfigured deploys.
- **S5 redact chokepoint** is load-bearing for PII — must be the only content→log/DB transform.
- Boundary tests must be in CI gate (phase 08) — failing boundary = blocked deploy.
- Allowlist default `silent` (not `reject`) for off-list — replying reveals bot exists.
- M7 AuditLog: bot events (pair/lookup/block/rate-limit) recorded with userId=null for admin forensics.

## Next Steps

- → Phase 07 UX layer consumes `GatingError`/rate-limit/allowlist reasons → maps to warm VN messages (allowlist-empty = no reply, not a user msg).

## Interfaces

**Consumes:** `BotSessionRow`, `BotConfig.allowlist`, `writeBotAudit` (phase 05), `notifyAdmin` (phase 08).
**Produces:**

- `export class GatingError extends Error { code: 'PAIRING_REQUIRED'|'RATE_LIMITED'|'OFFLIST'|'ALLOWLIST_EMPTY' }`
- `export function assertPaired(oaUserId: string, tx?: PrismaTx): Promise<void>` (re-fetches fresh, S2)
- `export function checkAllowlist(oaUserId: string): { allowed: boolean; reason: 'onlist'|'offlist'|'empty' }`
- `export function checkRateLimit(oaUserId: string): { allowed: boolean; reason?: string; retryAfterMs?: number }`
- `export const redactLogger: { info(msg, meta?), warn, error, debug }`
- `export function redact(input: string): string` (phone +84/84/0, amount default-mask, address)
- `export async function logBotMessage(input: { oaUserId: string; direction: 'INBOUND'|'OUTBOUND'; msgId?: string; content: string; toolCalled?: string; functionCallHadError?: boolean; errorFlag?: boolean }): Promise<void>` (redact chokepoint)
