# Phase 00 — Demand gate (non-code, blocking pre-build measurement)

## Context Links

- Plan: `plan.md` (root — Global Constraints: demand-gate-first; Go-live blockers)
- Predict rec #1: `plans/reports/predict-260628-0007-zalo-customer-care-bot.md`
- Red-team F3-ops: demand-gate ordering (this phase blocks phase-02 build).

## Overview

- **Priority**: P1 (BLOCKING — gates phase-02)
- **Status**: pending
- **Effort**: 2h (admin time over 2 weeks + 1h decision)
  NON-CODE gate. Admin measures real Zalo DM demand for 2 weeks before committing to full bot build. Bot cannot go live (and should not be built) without evidence of ≥15-20 lookups/day. If demand LOW → keyword-only (cheap) or abandon (YAGNI). **No code in this phase.**

## Key Insights

- zca-js carried structural ban risk justifying any volume; **OA has near-zero ban risk but real registration overhead** (VN business verification + 24h review + DNS). Demand must justify that overhead.
- 1-admin shop: admin's intuition ≠ data. 2-week logbook converts guess → decision.
- Threshold 15-20 lookups/day = point where async-Gemini bot pays for itself vs admin manually answering.
- Below threshold: cheaper to ship keyword-only responder (no Gemini, no pairing) — phase-01 schema still useful, phase-02..07 trimmed.

## Requirements

### Functional

- Admin keeps a **DM logbook** (spreadsheet/notes) for **14 consecutive days**: each inbound Zalo DM → row {date, time, customerHandle, intent-category(price/stock/order-status/debt/hours/area/other), wasLookup(y/n), admin-resolved-how(reply/ignored/call)}.
- After 14 days, admin computes: total DMs, lookups/day average, top-3 intent categories, peak-hour band.
- Decision recorded in `plans/.../phase-00-demand-gate.md` Decision section (this file).

### Non-functional

- Logbook is **private to admin** — no customer PII persisted in plan files (redact handles).
- 14-day window must be representative (avoid holidays/launch weeks — note if skewed).

## Architecture

None — non-code. Flow:

```mermaid
flowchart LR
    LOG[Admin DM logbook 14d] --> COUNT{lookups/day avg?}
    COUNT -->|>=15-20| FULL[DECISION: full bot build — proceed phase-01+]
    COUNT -->|5-14| KEYWORD[DECISION: keyword-only responder — trim phases 04-07]
    COUNT -->|<5| ABANDON[DECISION: abandon — document, revisit later]
```

## Decision Rubric (binding)

| lookups/day avg | Decision                                                                | Phases executed                                  |
| --------------- | ----------------------------------------------------------------------- | ------------------------------------------------ |
| ≥ 15-20         | **Full bot build** (OA webhook + Gemini + pairing + gating)             | 01 → 08                                          |
| 5-14            | **Keyword-only** (OA webhook + static fast-path, NO Gemini, NO pairing) | 01 (trim) → 02 → 07 (fast-path only) → 08 (trim) |
| < 5             | **Abandon** — file decision, revisit next quarter                       | none                                             |

Modifier (override up): if ≥40% of lookups are price/stock (automatable), lower threshold to 10/day. If ≥40% are order-status/debt (require pairing), keep 15-20 floor.

## Related Code Files

**None** (non-code phase). Output = a filled Decision section below + a private logbook artifact (not committed).

## Implementation Steps

1. Admin creates DM logbook (spreadsheet): columns date, time, handle, intent, wasLookup, resolvedHow.
2. Admin logs every inbound DM for 14 consecutive days (set daily reminder).
3. Day 15: admin computes `avgLookupsPerDay = totalLookups / 14`, category breakdown, peak-hour.
4. Admin applies Decision Rubric → picks Full / Keyword-only / Abandon.
5. Admin fills **Decision** section below (commit this file).
6. If Full → unblock phase-01. If Keyword-only → note trimmed phase scope in plan.md. If Abandon → close plan.

## Todo Checklist

- [ ] DM logbook created (private, not committed)
- [ ] 14 consecutive days logged (note window dates)
- [ ] `avgLookupsPerDay` computed
- [ ] intent-category breakdown computed (price/stock/order-status/debt/hours/area/other)
- [ ] Decision Rubric applied → outcome recorded below
- [ ] (if Full) phase-01 unblocked

## Decision (FILL IN — admin)

- **Logbook window**: `[YYYY-MM-DD]` → `[YYYY-MM-DD]` (14 days)
- **Total DMs**: `_`
- **Total lookups (wasLookup=y)**: `_`
- **avgLookupsPerDay**: `_`
- **Top-3 intents**: `_, _, _`
- **Peak hour band**: `_`
- **Rubric outcome**: `[Full build | Keyword-only | Abandon]`
- **Override applied**: `[Y/N — rationale]`
- **Admin signature + date**: `_`
- **Phase-01 unblocked**: `[Y/N]`

## Success Criteria

- 14-day logbook exists with daily entries (no gaps >2 consecutive days).
- A single unambiguous decision recorded.
- Plan.md phase table updated to reflect trimmed scope if keyword-only.

## Risk Assessment

| Risk                                                | L×I      | Mitigation                                        |
| --------------------------------------------------- | -------- | ------------------------------------------------- |
| Admin skips logging → no decision → phase-02 stalls | Med×High | Daily reminder; this phase is BLOCKING by design. |
| Non-representative window (holiday/launch)          | Med×Med  | Note skew in Decision; extend if needed.          |
| Threshold mis-set (too high → abandon real demand)  | Low×High | Modifier clause (40% automatable → lower floor).  |

## Security Considerations

- Logbook = PII (customer handles + intents). Keep **off-repo** (local spreadsheet). Never paste raw handles into plan files.
- Decision section uses aggregates only.

## Next Steps

- **Full** → phase-01 (scaffold + schema migration).
- **Keyword-only** → phase-01 (trim: no BotSession FSM, no pairing) + phase-02 + phase-07 fast-path only.
- **Abandon** → close plan, revisit next quarter.

## Interfaces

**Consumes:** real Zalo DM volume (admin inbox).
**Produces:** `{ outcome: 'full'|'keyword'|'abandon'; avgLookupsPerDay: number; window: {start,end} }` — recorded in Decision section; unblocks (or trims/cancels) phase-01.
