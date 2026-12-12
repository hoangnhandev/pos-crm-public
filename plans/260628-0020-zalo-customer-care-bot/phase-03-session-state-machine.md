# Phase 03 — BotSession state machine (DB-backed, fail-close, TTL)

## Context Links

- Report: `predict-260628-0007-zalo-customer-care-bot.md` (state persistence agreement, race #12)
- Schema (phase 01 added): `BotSession { oaUserId PK, state, customerId?, history?, lastMessageAt, ... }`
- DB singleton: `src/server/db.server.ts`
- Red-team S2 (TOCTOU): this phase owns session read; phase-06 adds re-fetch-in-tx + boundary test.

## Overview

- **Priority**: P1
- **Status**: pending
- **Effort**: 4h
  Implement DB-backed session state machine. 3 states (GUEST/PAIRING/PAIRED). Fail-close default: unknown/restart → GUEST. NEVER auto-promote. TTL expiry → GUEST. This phase owns session lifecycle; pairing transition logic lands in phase 05 (`verifyPairingCode`).

## Key Insights

- State MUST be DB (not in-process) — worker restart mid-conversation must not lose/corrupt state (predict agreement #4, scenario #22).
- Default unknown→GUEST = fail-close (scenario #33 mitigation root).
- PAIRING is transient: set when bot asks for code, reset to GUEST on TTL (~5min) if no code arrives (scenario #20).
- PAIRED requires `customerId` non-null invariant. Any state read without customerId on PAIRED → demote to GUEST + log anomaly.
- Race #12 (2 oaUserId pair 1 customer) solved by `Customer.oaUserId @unique` (phase 01) + FOR UPDATE in pairing tx (phase 05).
- History `Json?` — keep last N turns (researcher rec: MAX_HISTORY_TURNS=10) to bound Gemini context (scenario #31 OOM).

## Requirements

### Functional

- `resolveSession(oaUserId)`: read BotSession; if absent → create GUEST; if `state=PAIRED` but `customerId` null → demote GUEST + log.
- `transitionToPairing(oaUserId)`: set PAIRING, clear TTL timer.
- `transitionToPaired(oaUserId, customerId)`: set PAIRED + customerId (called from phase 05 tx).
- `resetToGuest(oaUserId)`: unpair (admin command + TTL).
- TTL sweeper: every 5min, PAIRING sessions idle >5min → GUEST; PAIRED/GUEST idle > `historyRetentionDays` → delete history (keep session row for known-user).
- `appendHistory(oaUserId, turn)`: push, trim to MAX_HISTORY_TURNS, update lastMessageAt.
- `getHistory(oaUserId)`: return array for Gemini context.

### Non-functional

- Every read/write via Prisma singleton (no new client).
- Try/catch on all ops → on DB error return safe GUEST default + flag (phase 07 handles user-facing error).
- History field capped (MAX_HISTORY_TURNS=10, MAX_HISTORY_BYTES ~32KB) to prevent OOM/bloat.

## Architecture — State Machine

```mermaid
stateDiagram-v2
    [*] --> GUEST: resolveSession (new/unknown)
    GUEST --> PAIRING: user asks "đơn của tôi" / sends invalid code
    PAIRING --> PAIRED: valid order code (phase 05 tx)
    PAIRING --> GUEST: TTL 5min / invalid code x3 / admin reset
    PAIRED --> GUEST: admin unpair / Customer.active=false
    PAIRED --> PAIRED: repeat visit (no re-pair)
    GUEST --> GUEST: repeat visit
    note right of GUEST: tools = searchProducts (+getFaq if content)
    note right of PAIRED: + getActiveOrders, getOutstandingDebt, getCustomer
```

## Related Code Files

**Create:**

- `src/zalo-bot/state/session-service.ts` — resolveSession, transitions, history. <200 lines.
- `src/zalo-bot/state/session-ttl.ts` — setInterval sweeper, idle thresholds.
- `src/zalo-bot/state/session-types.ts` — `BotUserState`, `BotSessionRow`, `HistoryTurn` types.

**Modify:** none (pure consumer of phase 01 schema).

## Implementation Steps

1. `state/session-types.ts`: types + constants `SESSION_PAIRING_TTL_MS=5*60*1000`, `MAX_HISTORY_TURNS=10`, `MAX_HISTORY_BYTES=32768`.
2. `state/session-service.ts`:
   - `resolveSession(oaUserId)`: `prisma.botSession.upsert({where:{oaUserId}, create:{oaUserId,state:'GUEST'}, update:{}})`. Post-read invariant check: PAIRED+null customerId → update GUEST + log.
   - `transitionToPairing`: `update({where:{oaUserId}, data:{state:'PAIRING'}})`.
   - `transitionToPaired(oaUserId, customerId)`: `update({state:'PAIRED', customerId})`. (Called inside phase 05 tx — accept `tx` param variant OR rely on FOR UPDATE locking customer first.)
   - `resetToGuest`: `update({state:'GUEST', customerId:null, history:null})`.
   - `appendHistory`: read history Json, push turn `{role, content, ts}`, trim by count+bytes, write.
   - `getHistory`: return parsed array.
   - All wrapped try/catch → on error log + return GUEST-safe defaults.
3. `state/session-ttl.ts`: `startTtlSweeper()` setInterval 5min:
   - PAIRING + lastMessageAt < now-5min → GUEST.
   - lastMessageAt < now-retention → null history (keep row).
4. `bootstrap.ts` (phase 02): call `startTtlSweeper()`.
5. Unit tests: resolve new→GUEST; PAIRED+null→demote; TTL sweep; history trim.

## Todo Checklist

- [ ] resolveSession upsert works (new + existing)
- [ ] fail-close: PAIRED without customerId → demoted + logged
- [ ] TTL sweeper demotes stale PAIRING
- [ ] history capped at 10 turns + 32KB
- [ ] DB error → GUEST default + flag (no throw to caller)
- [ ] unit tests pass

## Success Criteria

- Restart worker mid-conversation → session state preserved (read from DB).
- PAIRING idle 6min → GUEST on next sweep.
- History never exceeds cap (fuzz test 100 turns).

## Risk Assessment

| Risk                                  | L×I      | Mitigation                                                                              |
| ------------------------------------- | -------- | --------------------------------------------------------------------------------------- |
| State drift (in-memory cache stale)   | Med×High | No cache — always read DB. Cost: ~5-10ms/query, acceptable.                             |
| History bloat OOM                     | Low×High | Cap turns+bytes; prune on append.                                                       |
| DB error leaves session stuck         | Med×Med  | try/catch → GUEST default; phase 07 user-facing fallback.                               |
| TTL sweeper races with active pairing | Low×Med  | Sweeper only demotes PAIRING (not mid-tx); pairing tx completes atomically in phase 05. |

## Security Considerations

- Fail-close default is the ROOT defense (scenario #33). Test explicitly: corrupt session (state=PAIRED, customerId=null) → must demote.
- Never expose raw history to user-facing logs (phase 06 redact).

## Next Steps

- → Phase 04 uses `resolveSession` + `getHistory` to drive Gemini tool-set per state.
- → Phase 05 calls `transitionToPaired` inside atomic pairing tx.

## Interfaces

**Consumes:** `prisma.botSession` (phase 01 model).
**Produces:**

- `export type BotUserState = 'GUEST'|'PAIRING'|'PAIRED'`
- `export interface BotSessionRow { oaUserId: string; state: BotUserState; customerId: number|null; history: HistoryTurn[]; lastMessageAt: Date; }`
- `export interface HistoryTurn { role: 'user'|'model'|'tool'; content: string; ts: number; toolName?: string }`
- `export const sessionService: { resolveSession(oaUserId): Promise<BotSessionRow>; transitionToPairing(oaUserId): Promise<void>; transitionToPaired(oaUserId, customerId, tx?): Promise<void>; resetToGuest(oaUserId): Promise<void>; appendHistory(oaUserId, turn): Promise<void>; getHistory(oaUserId): Promise<HistoryTurn[]>; }`
- `export function startTtlSweeper(): NodeJS.Timeout`
