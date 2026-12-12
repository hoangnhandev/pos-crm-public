# Phase 05 — UI Tab trong /dang-bai (schedule CRUD + history + kill-switch)

## Context Links

- Spec: `plans/reports/brainstorm-260628-auto-daily-post.md` §7 UI
- Current route: `src/routes/dang-bai.tsx` (loader channels+products, render `<AdGeneratorForm>`)
- Current form: `src/components/marketing/ad-generator-form.tsx` (state machine pattern)
- Scenarios High: #7/#8 (times empty/format zod), #9 (daysOfWeek), #51 (WEEKLY empty days), #53 (max times spam), #2 (STAFF 403)
- Code standards: `docs/code-standards.md:18-21` (TanStack server fn import rules), `:52` requireAdmin

## Overview

- **Priority:** P2
- **Status:** pending
- **Effort:** 4h
- Tab mới trong `/dang-bai`: "Đăng thủ công" (hiện tại) | "Tự động hằng ngày". Tab tự động: form CRUD schedule + list (kill-switch) + Run history + "Thử lại" + "Tạm dừng tất cả". Zod strict.

## Key Insights

- **Tab pattern**: dùng `<Tabs>` shadcn/ui. Wrap `<AdGeneratorForm>` trong tab "Đăng thủ công", tab mới render `<AutoPostTab>`.
- **Server fns** trong `src/lib/auto-post.functions.ts` (TanStack rule: `createServerFn` CHỈ `*.functions.ts`). Mọi fn `requireAdmin()` đầu handler (scenario #37 CRITICAL — STAFF 403).
- **Zod strict** (scenario #7/#8/#9/#51/#53):
  - `prompt`: `z.string().trim().min(10).max(2000)`.
  - `times`: `z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)).min(1).max(4)`.
  - `daysOfWeek`: `z.array(z.number().int().min(0).max(6))` — WEEKLY require `.min(1)`.
  - `frequency`: `z.enum(["DAILY","WEEKLY"])`.
  - `channelId`: `z.string().min(1)`.
  - Max active schedules = 3 (check server-side before create).
- **nextDueAt compute ngay khi tạo** (scenario #20 High) — server fn tạo schedule → compute nextDueAt → save.
- **"Thử lại"** (scenario #23): tạo Run mới (KHÔNG update), gọi `generateAndPublishAd` với productId cũ hoặc pick mới.
- **"Tạm dừng tất cả"**: server fn `pauseAllSchedules()` set `active=false` toàn bộ (kill-switch khẩn).
- **File <200 dòng** (CLAUDE.md): tách 3 component (`auto-post-tab.tsx`, `auto-post-schedule-form.tsx`, `auto-post-run-history.tsx`).
- **Server fn gọi pattern**: có `.validator()` → `fn({ data: {...} })` (code-standards:21).

## Requirements

### FR

- Server fns `src/lib/auto-post.functions.ts`:
  - `listSchedules()` GET → `{id, channelId, prompt, frequency, daysOfWeek, times, active, nextDueAt, lastRunAt}[]`.
  - `createSchedule({ data })` POST → validate zod + max active + compute nextDueAt.
  - `updateSchedule({ data: { id, ... } })` POST.
  - `deleteSchedule({ data: { id } })` POST.
  - `toggleScheduleActive({ data: { id, active } })` POST (kill-switch per schedule).
  - `pauseAllSchedules()` POST (kill-switch toàn bộ).
  - `listRuns({ data: { scheduleId?, limit } })` POST → Run history.
  - `retryRun({ data: { runId } })` POST → tạo Run mới + pipeline.
- UI components:
  - `<AutoPostTab>`: loader schedules+channels+runs, render form+list+history.
  - `<AutoPostScheduleForm>`: channel Select, prompt Textarea, frequency RadioGroup, daysOfWeek checkbox grid (T2-CN), times multi Input HH:mm, submit/edit.
  - `<AutoPostRunHistory>`: table Run (status badge, product, time, postId, error truncate), nút "Thử lại" cho FAILED.
- `<Tabs>` trong `/dang-bai` route.

### NFR

- Mọi server fn requireAdmin (STAFF 403).
- Component <200 dòng/file.
- Toast (sonner) confirm mutation.
- Responsive mobile (checkbox grid + times stack).

## Interfaces

### Consumes

- `src/lib/marketing.functions.ts` `listBufferChannels` (channel options).
- `src/server/auto-post-service.server.ts` `generateAndPublishAd` (retry).
- `src/server/auto-post-scheduler.server.ts` `computeNextDueAt` (create/update schedule).
- Phase 01 Prisma models.

### Produces

- `src/lib/auto-post.functions.ts` (8 server fns, signatures trên).
- `src/lib/types.ts`: `+ScheduleDTO`, `+AutoPostRunDTO`, `+ScheduleInput` (zod inferred).
- `src/components/marketing/auto-post-tab.tsx`.
- `src/components/marketing/auto-post-schedule-form.tsx`.
- `src/components/marketing/auto-post-run-history.tsx`.

```ts
// Pseudocode: zod schema (shared src/lib/types.ts)
const timeStr = /^([01]\d|2[0-3]):[0-5]\d$/;
export const scheduleInputSchema = z
  .object({
    id: z.number().int().optional(),
    channelId: z.string().min(1, "Chọn kênh Facebook"),
    prompt: z.string().trim().min(10, "Prompt quá ngắn").max(2000),
    frequency: z.enum(["DAILY", "WEEKLY"]),
    daysOfWeek: z.array(z.number().int().min(0).max(6)),
    times: z.array(z.string().regex(timeStr)).min(1, "Phải có ≥1 giờ").max(4, "Tối đa 4 giờ/ngày"),
  })
  .refine((d) => d.frequency !== "WEEKLY" || d.daysOfWeek.length >= 1, {
    message: "WEEKLY cần ≥1 ngày",
    path: ["daysOfWeek"],
  });
export type ScheduleInput = z.infer<typeof scheduleInputSchema>;
```

```tsx
// Pseudocode: server fn create (requireAdmin + max active + nextDueAt)
export const createSchedule = createServerFn({ method: "POST" })
  .validator((raw: unknown) => scheduleInputSchema.parse(raw))
  .handler(async ({ data }) => {
    const user = await requireAdmin(); // scenario #37 CRITICAL
    const activeCount = await prisma.autoPostSchedule.count({ where: { active: true } });
    if (activeCount >= 3) return { ok: false, error: "Tối đa 3 lịch đang chạy. Tạm dừng bớt." };
    const nextDueAt = computeNextDueAt(data.frequency, data.daysOfWeek, data.times);
    const sch = await prisma.autoPostSchedule.create({
      data: { ...data, nextDueAt, createdBy: user.id },
    });
    await logAudit({
      userId: user.id,
      action: "auto_post_schedule_create",
      entity: "AutoPostSchedule",
      entityId: String(sch.id),
    });
    return { ok: true, schedule: sch };
  });
```

```tsx
// Pseudocode: retry (tạo Run mới, scenario #23)
export const retryRun = createServerFn({ method: "POST" })
  .validator((raw: unknown) => z.object({ runId: z.bigint() }).parse(raw))
  .handler(async ({ data }) => {
    await requireAdmin();
    const old = await prisma.autoPostRun.findUnique({ where: { id: data.runId } });
    if (!old || !old.productId) return { ok: false, error: "Run gốc không có SP" };
    const sch = await prisma.autoPostSchedule.findUnique({ where: { id: old.scheduleId } });
    if (!sch) return { ok: false, error: "Lịch đã bị xóa" };
    const run = await prisma.autoPostRun.create({
      data: { scheduleId: sch.id, productId: old.productId, status: "PENDING" },
    });
    const res = await generateAndPublishAd({
      channelId: sch.channelId,
      productId: old.productId,
      prompt: sch.prompt,
    });
    await prisma.autoPostRun.update({
      where: { id: run.id },
      data: res.ok
        ? { status: "SUCCESS", postId: res.postId, imageUrl: res.imageUrl }
        : { status: "FAILED", error: res.message },
    });
    return { ok: res.ok, run };
  });
```

## Related Code Files

- **Create:** `src/lib/auto-post.functions.ts`, `src/components/marketing/auto-post-tab.tsx`, `src/components/marketing/auto-post-schedule-form.tsx`, `src/components/marketing/auto-post-run-history.tsx`
- **Modify:** `src/routes/dang-bai.tsx` (+`<Tabs>` wrap), `src/lib/types.ts` (+zod schemas + DTOs)
- **Delete:** none

## Implementation Steps

1. `src/lib/types.ts`: thêm `scheduleInputSchema` + DTO types (pseudocode).
2. `src/lib/auto-post.functions.ts`: 8 server fns (listSchedules GET, create/update/delete/toggle/pauseAll/listRuns/retry POST). Mỗi fn `requireAdmin()` đầu. Audit log create/update/delete.
3. `src/components/marketing/auto-post-schedule-form.tsx`: form React Hook Form HOẶC useState (KISS — useState đủ), channel Select (từ props), prompt Textarea (default template), frequency RadioGroup, daysOfWeek checkbox grid 7 ô (T2-T7-CN), times Input HH:mm add/remove (max 4), submit gọi `createSchedule({data})`. Edit mode nhận `schedule?` prop prefill.
4. `src/components/marketing/auto-post-run-history.tsx`: table Run (scheduleId, productId→name, status badge SUCCESS green/FAILED red/SKIPPED amber/PENDING gray, createdAt, postId link, error truncate 100 chars), nút "Thử lại" cho FAILED/PENDING → `retryRun({data:{runId}})`.
5. `src/components/marketing/auto-post-tab.tsx`: loader `listSchedules()` + `listBufferChannels()` + `listRuns({data:{limit:50}})`, render: nút "Tạm dừng tất cả" (pauseAllSchedules), list schedules (toggle active kill-switch, edit, xóa, hiển thị nextDueAt formatted Asia/Ho_Chi_Minh), form (create hoặc edit), history table.
6. `src/routes/dang-bai.tsx`: wrap `<Tabs defaultValue="manual">`: tab "Đăng thủ công" → `<AdGeneratorForm>`, tab "Tự động hằng ngày" → `<AutoPostTab>`.
7. Toast (sonner) mỗi mutation success/error.
8. Verify STAFF truy cập → server fn 403 (toast error, KHÔNG crash trang).

## Todo List

- [ ] types.ts zod + DTOs
- [ ] auto-post.functions.ts (8 fns requireAdmin)
- [ ] auto-post-schedule-form.tsx
- [ ] auto-post-run-history.tsx
- [ ] auto-post-tab.tsx (loader + kill-switch)
- [ ] dang-bai.tsx Tabs wrap
- [ ] STAFF 403 verify
- [ ] Zod reject: empty times, "25:99", WEEKLY empty days, prompt <10

## Success Criteria

- Admin tạo schedule → nextDueAt hiện trên UI (format Asia/Ho_Chi_Minh).
- Zod reject invalid input (empty times, "25:99", WEEKLY no days, prompt <10) → 400 + toast.
- Max 3 active → create bị chặn + toast rõ.
- Toggle active (kill-switch) → next tick skip/pick.
- "Tạm dừng tất cả" → all active=false.
- FAILED "Thử lại" → tạo Run mới + pipeline.
- STAFF truy cập → 403 (KHÔNG crash).
- Mobile responsive.
- `bunx tsc --noEmit` exit 0.

## Risk Assessment

| Risk                                 | Sev      | Mitigation                                                                |
| ------------------------------------ | -------- | ------------------------------------------------------------------------- |
| Server fn thiếu requireAdmin         | Critical | Code review gate + pattern check (mỗi fn dòng 2).                         |
| STAFF thấy tab rồi 403 crash         | High     | requireAdmin throw → TanStack catch → toast error. Loader dùng try/catch. |
| nextDueAt format sai TZ hiển thị     | Medium   | `Intl.DateTimeFormat("vi-VN",{timeZone:"Asia/Ho_Chi_Minh"})`.             |
| Form phức tạp mobile                 | Low      | Stack vertical, checkbox grid responsive.                                 |
| Channel list rỗng (Buffer misconfig) | Medium   | Form cảnh báo "chưa có kênh FB".                                          |

## Security Considerations

- **requireAdmin mọi schedule mutation** (create/update/delete/toggle/pauseAll/retry) — scenario #37 CRITICAL.
- listSchedules/listRuns cũng requireAdmin (data internal).
- prompt có thể chứa PII (scenario #46) — UI cảnh báo nhỏ "Không nhập thông tin khách hàng".
- KHÔNG render `dangerouslySetInnerHTML` cho prompt/error (React escape).

## Next Steps

- Phase 06 tests + docs.
- Deploy prerequisite: tạo Telegram bot + chat_id, set CRON_TOKEN random, `dokku cron:add`.
