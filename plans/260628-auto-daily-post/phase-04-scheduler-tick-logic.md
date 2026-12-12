# Phase 04 — Scheduler Tick Logic (due query + grace + dedup LRU + nextDueAt + orphan-safe PENDING)

## Context Links

- Spec: `plans/reports/brainstorm-260628-auto-daily-post.md` §4 Anti-dedup, §5 Retry policy, data flow
- Phase 02 route shell: `src/routes/api.cron.auto-post.ts` (withAdvisoryLock)
- Phase 03 service: `src/server/auto-post-service.server.ts` (`generateAndPublishAd`), `telegram-service.server.ts`
- Scenarios CRITICAL: #12 (orphan R2), #41 (cross-schedule race); High: #13 (grace), #15 (cross-time dedup), #16/#25 (timezone), #17 (spam throttle), #20 (nextDueAt null), #50 (past time skip)

## Overview

- **Priority:** P1 (CRITICAL orphan + race)
- **Status:** pending
- **Effort:** 4h
- Body `runAutoPostTick()` trong route phase 02. Query due schedules → pick SP dedup → pipeline → ghi Run (PENDING trước, finalize sau) → nextDueAt → Telegram.

## Key Insights

- **Orphan-safe PENDING pattern (CRITICAL #12)**: ghi `AutoPostRun status=PENDING` (productId, scheduleId) TRƯỚC khi gọi `generateAndPublishAd`. Sau pipeline → update SUCCESS/FAILED. Nếu crash giữa 2 → Run stuck PENDING (admin thấy trong history, retry manual). KHÔNG orphan R2 vô hình.
  - Refine: PENDING ghi SAU khi pick SP (để productId có). Pipeline fail giữa R2+Buffer → Run PENDING → admin "Thử lại" hoặc mark FAILED manual. Acceptable (visible > silent).
- **Cross-schedule dedup race (#41 High)**: advisory lock per-tick KHÔNG chặn 2 schedule pick cùng SP trong cùng tick. **Mitigate: dedup pick trong cùng `$transaction` + `SELECT ... FOR UPDATE` candidate SP set**, HOẶC lock broader `pg_advisory_xact_lock(hash('auto-post-pick'))` quanh portion pick+create-PENDING (chặn cross-schedule trong cùng tick). **Chốt: advisory lock broader 1 chỗ pick** (KISS, lock key khác tick-lock).
  - → 2 advisory locks: tick-level (phase 02, chặn double-fire) + pick-level (chốt này, chặn cross-schedule pick). Pick-level wrap: query candidate → chọn SP → create PENDING → commit. Pipeline (Gemini/R2/Buffer) chạy NGOÀI pick-lock (long-running, không hold lock).
- **nextDueAt compute (Asia/Ho_Chi_Minh, #16/#25)**: times local HH:mm, daysOfWeek 0-6. Compute next DateTime UTC từ `now`. Logic:
  - DAILY: next time slot hôm nay sau now, nếu hết → mai đầu tiên.
  - WEEKLY: next (day ∈ daysOfWeek, time ∈ times) sau now.
  - **Quá khứ không fire ngay (#50)**: tạo schedule giờ đã qua → nextDueAt = lần kế tiếp (không fire quá khứ).
- **Grace 15min (#13)**: schedule `nextDueAt <= now + 15min` → fire. Quá 15min → skip (mark SKIPPED? NO — skip silent, compute next). **Chốt: due = `nextDueAt <= now` AND `now - nextDueAt < 15min`**; quá 15min → recompute nextDueAt, KHÔNG fire.
- **Spam throttle (#17)**: nếu 0 SP ảnh → SKIPPED + Telegram "hết SP" **throttle 1/ngày** (check `AutoPostRun status=SKIPPED createdAt > today` trước khi notify).
- **Hết SP ảnh → SKIPPED** vẫn tính nextDueAt (lịch trôi).
- **AuditLog song song** (#47): ghi `action=auto_post_publish` cho SUCCESS (consistency manual `buffer_publish`). FAILED/SKIPPED chỉ Run (KHÔNG audit).
- **"Thử lại" tạo Run mới** (#23) — phase 05.

## Requirements

### FR

- `runAutoPostTick()` trong `src/server/auto-post-scheduler.server.ts`:
  - Query `AutoPostSchedule WHERE active=true AND nextDueAt IS NOT NULL AND nextDueAt <= now AND now - nextDueAt < 15min`.
  - Mỗi schedule: pick SP (dedup) → PENDING → pipeline → finalize.
  - Compute nextDueAt mới (luôn, dù fail/skip).
- `pickProductForAutoPost(scheduleId, tx)` — dedup query LRU (productId có ảnh, active, NOT recent N ngày SUCCESS/SKIPPED), trong pick-lock txn.
- `computeNextDueAt(frequency, daysOfWeek, times, from)` → DateTime (Asia/Ho_Chi_Minh → UTC).
- `notifyAutoPostResult(status, schedule, product?)` — Telegram (throttle SKIPPED).

### NFR

- Tick handler idempotent (re-run cùng tick → no double post nhờ PENDING check + lock).
- nextDueAt stable across DST (explicit timezone, KHÔNG depend server TZ).
- Pipeline long-running KHÔNG hold advisory lock.

## Interfaces

### Consumes

- Phase 02: `withAdvisoryLock(jobName, fn)` (`src/server/advisory-lock.server.ts`).
- Phase 03: `generateAndPublishAd`, `sendTelegramMessage`, `isTelegramConfigured`, `sanitizeError`.
- Phase 01: Prisma models `AutoPostSchedule`, `AutoPostRun`, `Product`.
- Env: `AUTO_POST_DEDUP_DAYS` (default 14), `AUTO_POST_GRACE_MIN` (default 15).

### Produces

- `src/server/auto-post-scheduler.server.ts`:
  ```ts
  export async function runAutoPostTick(): Promise<{
    processed: number;
    skipped: number;
    failed: number;
  }>;
  export async function pickProductForAutoPost(
    scheduleId: number,
    tx: PrismaTransaction,
  ): Promise<{ productId: number } | null>;
  export function computeNextDueAt(
    freq: AutoPostFrequency,
    days: number[],
    times: string[],
    from?: Date,
  ): Date;
  ```
- Route `src/routes/api.cron.auto-post.ts` gọi `runAutoPostTick()` (replace placeholder phase 02).

```ts
// Pseudocode: tick
export async function runAutoPostTick() {
  const now = new Date();
  const grace = Number(process.env.AUTO_POST_GRACE_MIN ?? 15) * 60_000;
  const due = await prisma.autoPostSchedule.findMany({
    where: { active: true, nextDueAt: { not: null, lte: now } },
  });
  let processed = 0,
    skipped = 0,
    failed = 0;
  for (const sch of due) {
    const ageMs = now.getTime() - (sch.nextDueAt?.getTime() ?? 0);
    if (ageMs > grace) {
      // quá grace → skip silent, recompute next
      await prisma.autoPostSchedule.update({
        where: { id: sch.id },
        data: { nextDueAt: computeNextDueAt(sch.frequency, sch.daysOfWeek, sch.times, now) },
      });
      continue;
    }
    // pick SP trong pick-lock (chặn cross-schedule race)
    const pick = await withAdvisoryLock("auto-post-pick", async () => {
      return await prisma.$transaction(async (tx) => pickProductForAutoPost(sch.id, tx));
    });
    if (!pick) {
      // hết SP ảnh
      await prisma.autoPostRun.create({
        data: {
          scheduleId: sch.id,
          productId: 0 /* sentinel */,
          status: "SKIPPED",
          error: "hết SP ảnh",
        },
      });
      await maybeNotifyNoProduct(sch.id); // throttle 1/day
      await updateNextDueAt(sch, now);
      skipped++;
      continue;
    }
    // PENDING trước pipeline (orphan-safe)
    const run = await prisma.autoPostRun.create({
      data: { scheduleId: sch.id, productId: pick.productId, status: "PENDING" },
    });
    const product = await prisma.product.findUnique({ where: { id: pick.productId } });
    const res = await generateAndPublishAd({
      channelId: sch.channelId,
      productId: pick.productId,
      prompt: sch.prompt,
    });
    if (res.ok) {
      await prisma.autoPostRun.update({
        where: { id: run.id },
        data: { status: "SUCCESS", postId: res.postId, imageUrl: res.imageUrl },
      });
      await logAudit({
        userId: null,
        action: "auto_post_publish",
        entity: "AutoPostRun",
        entityId: String(run.id),
        meta: { scheduleId: sch.id, productId: pick.productId, postId: res.postId },
      });
      await sendTelegramMessage(`✅ Đã đăng SP "${product?.name}" (lịch #${sch.id})`);
      processed++;
    } else {
      await prisma.autoPostRun.update({
        where: { id: run.id },
        data: { status: "FAILED", error: res.message },
      });
      await sendTelegramMessage(`❌ Lịch #${sch.id} FAIL [${res.step}]: ${res.message}`);
      failed++;
    }
    await updateNextDueAt(sch, now); // luôn, dù fail/skip
  }
  return { processed, skipped, failed };
}
```

```ts
// Pseudocode: dedup pick (LRU)
export async function pickProductForAutoPost(scheduleId, tx) {
  const N = Number(process.env.AUTO_POST_DEDUP_DAYS ?? 14);
  const cutoff = new Date(Date.now() - N * 86_400_000);
  // candidate: active, có ảnh, NOT in recent SUCCESS/SKIPPED Runs → LRU (lastRunAt NULLS FIRST)
  const candidates = await tx.$queryRaw<Array<{ id: number }>>`
    SELECT p.id FROM "Product" p
    WHERE p.active = true AND p."imageUrl" IS NOT NULL
      AND p.id NOT IN (
        SELECT r."productId" FROM "AutoPostRun" r
        WHERE r."createdAt" > ${cutoff} AND r.status IN ('SUCCESS','SKIPPED')
      )
    ORDER BY (SELECT MIN(r2."createdAt") FROM "AutoPostRun" r2 WHERE r2."productId"=p.id) NULLS FIRST
    LIMIT 5`; // FOR UPDATE có thể thêm nếu cần
  if (candidates.length === 0) return null;
  return { productId: candidates[0].id };
}
```

```ts
// Pseudocode: computeNextDueAt (Asia/Ho_Chi_Minh, UTC)
import { Temporal } from "temporal-polyfill"; // hoặc Intl + manual
export function computeNextDueAt(freq, days, times, from = new Date()): Date {
  // times sorted asc HH:mm; days sorted asc (0=CN)
  const TZ = "Asia/Ho_Chi_Minh";
  const now = Temporal.Instant.fromEpochMs(from.getTime()).toZonedDateTimeISO(TZ);
  const validDays = freq === "DAILY" ? [0, 1, 2, 3, 4, 5, 6] : days;
  for (let dayOffset = 0; dayOffset < 8; dayOffset++) {
    const cand = now.add({ days: dayOffset });
    if (!validDays.includes(cand.dayOfWeek === 7 ? 0 : cand.dayOfWeek)) continue; // 0=CN mapping
    for (const t of times.sort()) {
      const [hh, mm] = t.split(":").map(Number);
      const candTime = cand.with({ hour: hh, minute: mm, second: 0, millisecond: 0 });
      if (dayOffset === 0 && candTime.compare(now) <= 0) continue; // quá khứ hôm nay → skip (#50)
      return new Date(candTime.toInstant().epochMilliseconds);
    }
  }
  throw new Error("computeNextDueAt: no valid slot in 7 days");
}
```

## Related Code Files

- **Create:** `src/server/auto-post-scheduler.server.ts` (tick + pick + nextDueAt + notify)
- **Modify:** `src/routes/api.cron.auto-post.ts` (gọi `runAutoPostTick` thay placeholder)
- **Delete:** none

## Implementation Steps

1. Cài `temporal-polyfill` (bun add) HOẶC dùng `Intl.DateTimeFormat` + manual arithmetic (KISS — prefer polyfill cho rõ).
2. Tạo `src/server/auto-post-scheduler.server.ts`:
   - `computeNextDueAt` (pseudocode trên) — unit test phase 06.
   - `pickProductForAutoPost(scheduleId, tx)` (pseudocode).
   - `maybeNotifyNoProduct(scheduleId)` — check SKIPPED today trước khi send (throttle).
   - `runAutoPostTick()` (pseudocode trên).
3. Wire route `api.cron.auto-post.ts`: replace `runAutoPostTick()` placeholder; return `{processed, skipped, failed}`.
4. Test dry-run flag: thêm `if (process.env.AUTO_POST_DRY_RUN==="1") { console.log(...); return {processed:0}; }` đầu tick (đóng khi prod).
5. Verify nextDueAt compute đúng cho DAILY/WEEKLY/empty-times (empty → throw, zod phase 05 chặn trước).

## Todo List

- [ ] computeNextDueAt (timezone explicit)
- [ ] pickProductForAutoPost (dedup LRU)
- [ ] maybeNotifyNoProduct (throttle)
- [ ] runAutoPostTick (PENDING pattern + pipeline + finalize)
- [ ] Wire route + dry-run flag
- [ ] Manual test: tạo schedule → set nextDueAt = now-5min → curl endpoint → verify post + Run + Telegram

## Success Criteria

- Schedule `nextDueAt` đến giờ → tick fire → post Buffer + Run SUCCESS + Telegram + AuditLog.
- Crash giữa PENDING+finalize → Run stuck PENDING (visible history, KHÔNG silent orphan).
- 0 SP ảnh → Run SKIPPED + Telegram "hết SP" (chỉ 1/ngày dù nhiều schedule).
- 2 schedule cùng giờ → KHÔNG pick cùng SP (pick-lock chặn).
- Quá grace 15min → skip silent + recompute next.
- `computeNextDueAt` ổn định across DST (unit test).
- `bunx tsc --noEmit` exit 0.

## Risk Assessment

| Risk                                          | Sev      | Mitigation                                                                                                                                                                                                                          |
| --------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Orphan R2 (crash giữa PENDING+finalize)       | Critical | PENDING pattern (visible, admin retry).                                                                                                                                                                                             |
| Cross-schedule pick cùng SP                   | High     | pick-level advisory lock broad.                                                                                                                                                                                                     |
| nextDueAt sai timezone/DST                    | High     | Temporal polyfill + unit test Asia/Ho_Chi_Minh.                                                                                                                                                                                     |
| Tick lâu (Gemini 15s) hold advisory lock      | Medium   | Pipeline chạy NGOÀI pick-lock (chỉ pick+PENDING trong lock).                                                                                                                                                                        |
| Sentinel productId=0 cho SKIPPED (FK vi phạm) | High     | **Fix: SKIPPED KHÔNG tạo Run với productId giả** — hoặc pick bất kỳ SP (last) để ghi productId thật, HOẶC schema cho `productId Int?` nullable. **Chốt: `productId Int?` nullable trong schema** (sửa phase 01) — SKIPPED ghi null. |
| Telegram fail block post                      | Low      | sendTelegramMessage best-effort, KHÔNG await block (HOẶC await nhưng catch).                                                                                                                                                        |

## Security Considerations

- Run.error chứa `sanitizeError` msg (phase 03) — KHÔNG raw secret.
- Telegram msg qua `sanitizeForTelegram`.
- Tick KHÔNG requireAdmin (cron) — token auth phase 02.
- AuditLog `auto_post_publish` consistency manual.

## Next Steps

- Phase 05 UI cho admin xem schedule + Run history + "Thử lại".
- **Action cho phase 01**: sửa `productId Int` → `productId Int?` (nullable cho SKIPPED). Update phase 01 schema block.
