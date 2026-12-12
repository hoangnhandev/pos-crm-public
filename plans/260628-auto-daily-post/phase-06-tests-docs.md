# Phase 06 — Tests + Validation + Docs Update

## Context Links

- All phases 01-05.
- Code standards: `docs/code-standards.md:43-48` Testing.
- Scenarios validate: #49 (sanitize), #16/#25 (timezone), #41 (race), #12 (orphan).
- Docs: `docs/system-architecture.md:110-121` (External Integrations), `docs/project-changelog.md`, `docs/codebase-summary.md`.

## Overview

- **Priority:** P2
- **Status:** pending
- **Effort:** 2h
- Unit tests (dedup, nextDueAt, zod, sanitize) + integration dry-run tick + E2E smoke + docs update.

## Key Insights

- **No mocks for DB** (dev-rule: real DB integration). Test gegen dev Postgres (cleanup sau).
- **Unit pure fns**: `computeNextDueAt`, `sanitizeError`, `scheduleInputSchema` — KHÔNG cần DB.
- **Integration**: `runAutoPostTick` dry-run flag → verify pick SP + nextDueAt, KHÔNG gọi Buffer/Gemini thật (mock service HOẶC DRY_RUN env skip pipeline — chốt DRY_RUN env skip pipeline).
- **E2E**: tạo schedule thật → wait tick → post lên test FB page + Telegram msg.
- Docs update 3 files.

## Requirements

### FR

- Unit tests:
  - `sanitize-error.test.ts`: regex mask `Bearer xxx`, `key=xxx`, `token:xxx`, `secret=xxx`, `password=xxx`, `api_key=xxx` → `***`.
  - `compute-next-due-at.test.ts`: DAILY next time today/mai; WEEKLY skip non-listed day; past time skip; DST boundary; empty times throw.
  - `schedule-input.test.ts`: zod reject empty times/"25:99"/WEEKLY-no-days/prompt<10; accept valid.
- Integration test:
  - `auto-post-scheduler.integration.test.ts`: seed schedule + products (có/không ảnh) → DRY_RUN tick → verify pick LRU + nextDueAt advance + SKIPPED khi hết SP.
- E2E smoke (manual runbook, KHÔNG CI):
  - Tạo schedule giờ tới +5min → wait → verify Buffer post + Telegram SUCCESS.
  - Force fail (sai channel) → verify Run FAILED + Telegram + retry button.
- Docs: update `system-architecture.md` (External Integrations + Ops cron), `project-changelog.md` (entry), `codebase-summary.md` (new files).

### NFR

- `bunx tsc --noEmit` exit 0.
- `bun run build` OK.
- Unit tests pass <5s.
- Integration tests cleanup data sau run.

## Interfaces

### Consumes

- Phase 03 `sanitizeError`, phase 04 `computeNextDueAt`, `runAutoPostTick`, phase 05 `scheduleInputSchema`.
- Test runner: project hiện có (check `package.json` `test` script — bun test HOẶC vitest).

### Produces

- `src/server/__tests__/sanitize-error.test.ts`
- `src/server/__tests__/compute-next-due-at.test.ts`
- `src/lib/__tests__/schedule-input.test.ts`
- `src/server/__tests__/auto-post-scheduler.integration.test.ts`
- Docs updates (3 files).

```ts
// Pseudocode: sanitize test cases
describe("sanitizeError", () => {
  const cases: [string, string][] = [
    ["Authorization: Bearer abc123xyz", "Bearer=***"],
    ["key=sk_live_abc123", "key=***"],
    ["token: tkn_999", "token=***"],
    ["secret=shhh", "secret=***"],
    ["password=p@ss", "password=***"],
    ["api_key=ak_123 api-key=ak2", "api_key=*** api-key=***"],
  ];
  it.each(cases)("masks %s → contains %s", (input, expected) => {
    const out = sanitizeError(new Error(input), "ctx");
    expect(out).toContain(expected);
    expect(out).not.toMatch(/abc123xyz|sk_live_abc123|tkn_999|shhh|p@ss|ak_123|ak2/);
  });
});
```

```ts
// Pseudocode: computeNextDueAt cases
describe("computeNextDueAt", () => {
  it("DAILY today next time", () => {
    const from = new Date("2026-06-28T01:00:00Z"); // 08:00 VN
    const next = computeNextDueAt("DAILY", [], ["09:00", "12:00"], from);
    expect(toVNHour(next)).toBe(9);
  });
  it("DAILY past time → mai", () => {
    const from = new Date("2026-06-28T05:00:00Z"); // 12:00 VN
    const next = computeNextDueAt("DAILY", [], ["09:00"], from);
    expect(toVNHour(next)).toBe(9);
    expect(diffDays(from, next)).toBe(1);
  });
  it("WEEKLY skip non-listed day", () => {
    // 2026-06-28 = CN (day 0); days=[2] (T3) → next T3
    const from = new Date("2026-06-28T01:00:00Z");
    const next = computeNextDueAt("WEEKLY", [2], ["09:00"], from);
    expect(next.getDay()).toBe(2);
  });
  it("empty times throw", () => {
    expect(() => computeNextDueAt("DAILY", [], [], new Date())).toThrow();
  });
});
```

## Related Code Files

- **Create:** 4 test files (`src/server/__tests__/*`, `src/lib/__tests__/*`)
- **Modify:** `docs/system-architecture.md`, `docs/project-changelog.md`, `docs/codebase-summary.md`
- **Delete:** none

## Implementation Steps

1. Check `package.json` test runner (`bun test` default HOẶC vitest). Nếu chưa có test infra → dùng `bun test` (built-in, KISS).
2. `src/server/__tests__/sanitize-error.test.ts` — 6 cases (pseudocode).
3. `src/server/__tests__/compute-next-due-at.test.ts` — DAILY/WEEKLY/past/DST/empty (pseudocode).
4. `src/lib/__tests__/schedule-input.test.ts` — zod accept/reject cases.
5. `src/server/__tests__/auto-post-scheduler.integration.test.ts` — seed (setup) + DRY_RUN tick + assert + teardown (delete seeded). Dùng dev DB thật.
6. `bunx tsc --noEmit` exit 0.
7. `bun run build` OK.
8. E2E manual runbook (ghi vào `docs/deploy-runbook.md` HOẶC section mới): tạo schedule + Telegram verify.
9. Update `docs/system-architecture.md`:
   - Section Ops: thêm "Dokku external cron → `/api/cron/<job>` (X-Cron-Token)".
   - Section External Integrations: thêm "Auto-Daily Post: schedule DB + tick + Telegram notify".
10. Update `docs/project-changelog.md`: entry "feat(auto-post): tự động đăng FB hằng ngày + Telegram notify".
11. Update `docs/codebase-summary.md`: list new files (services, components, route).

## Todo List

- [ ] sanitize-error.test.ts (6 regex cases)
- [ ] compute-next-due-at.test.ts (DAILY/WEEKLY/past/DST/empty)
- [ ] schedule-input.test.ts (zod)
- [ ] auto-post-scheduler.integration.test.ts (DRY_RUN, dev DB)
- [ ] bunx tsc --noEmit exit 0
- [ ] bun run build OK
- [ ] E2E runbook docs
- [ ] system-architecture.md update
- [ ] project-changelog.md entry
- [ ] codebase-summary.md update

## Success Criteria

- All unit tests pass.
- Integration test pass (dev DB, cleanup OK).
- `bunx tsc --noEmit` exit 0, `bun run build` OK.
- E2E: schedule → post FB ≤60s trễ + Telegram SUCCESS msg received.
- Docs 3 files updated, cross-links OK.
- Sanitize test proves no secret leak to Telegram.

## Risk Assessment

| Risk                                   | Sev    | Mitigation                                                                               |
| -------------------------------------- | ------ | ---------------------------------------------------------------------------------------- |
| Integration test fail CI (DB state)    | Medium | Setup/teardown strict; DRY_RUN skip external calls.                                      |
| Telegram bot chưa có → E2E skip notify | Medium | Mock HOẶC defer E2E notify đến khi bot tạo.                                              |
| computeNextDueAt DST edge miss         | Medium | Add DST boundary test (last Sunday March/October VN no DST — VN không có DST, simplify). |
| Test infra chưa setup                  | Low    | `bun test` built-in, no extra dep.                                                       |

## Security Considerations

- Test KHÔNG commit real secrets (dùng fake `Bearer test-token-xyz`).
- Integration test KHÔNG gọi Buffer/Gemini thật (DRY_RUN env skip).
- Sanitize test là gate cho scenario #49 CRITICAL — PHẢI pass.

## Next Steps

- Deploy: prerequisite Telegram bot + CRON_TOKEN + `dokku cron:add`.
- Future cron jobs reuse phase 02 pattern (cleanup-audit, backup-verify).
- Out-of-scope deferred (analytics, Buffer webhook, Zalo).
