---
title: "Tự động đăng hằng ngày (Auto-Daily Post)"
description: "Cron endpoint + AutoPostSchedule/Run DB để tự đăng quảng cáo FB hằng ngày (Gemini+R2+Buffer) + Telegram notify."
status: code-complete (deploy-pending)
priority: P2
effort: 16h
branch: main
tags: [marketing, cron, automation, telegram, phase-06]
blockedBy: [260627-2207-facebook-ad-auto-post]
blocks: []
created: 2026-06-28
---

## Overview

Admin cấu hình schedule (channel/prompt/frequency/days/times) → Dokku cron gọi `POST /api/cron/auto-post` mỗi phút → tick query schedule đến giờ → anti-dedup pick SP (có ảnh, LRU, NOT recent N ngày) → tái dùng pipeline Gemini+R2+Buffer (DRY service) → ghi AutoPostRun + AuditLog → Telegram notify OK/fail/skip. UI = tab mới trong `/dang-bai`.

**Stack:** TanStack Start (nitro node-server, 1 dyno Dokku) + Prisma 7 + Postgres. KHÔNG Express, KHÔNG background worker trong app — cron bên ngoài Dokku.

## Global Constraints (binding — copy verbatim)

- **TanStack Start nitro node-server 1 dyno Dokku.** Cron = Dokku external → HTTP endpoint (KHÔNG setInterval/node-cron trong app vì dyno restart + drift). (researcher-260628-cron-timing-telegram.md; system-architecture.md:104)
- **Prisma 7** — `prisma.config.ts` không auto-load `.env`, source trước khi migrate. (memory: prisma7-migrate-env-loading)
- **KHÔNG Express** — server fns TanStack, routes file-based. (code-standards.md:9-14)
- **`createServerFn` PHẢI nằm `*.functions.ts`**; import server-only (`@/server/*`) CHỈ trong handler body, KHÔNG builder chain. (code-standards.md:18-21)
- **File name kebab-case, <200 dòng/module** — vượt tách. (CLAUDE.md, code-standards.md:25-26)
- **TypeScript strict, không `any`** (trừ Prisma JSON `as Prisma.InputJsonValue`). (code-standards.md:28)
- **`requireAdmin()` mọi schedule mutation server fn** (STAFF chặn 403). (code-standards.md:52; scenario #37 CRITICAL)
- **CRON_TOKEN env only, constant-time compare, POST-only endpoint (GET→404), KHÔNG log token.** (decision locked; scenario #2,#36 CRITICAL)
- **Sanitize secret** trong Telegram msg + Run.error — reuse `sanitize()` marketing.functions (regex key/Bearer/token/secret). (decision locked; scenario #49 CRITICAL)
- **Env mới bắt buộc:** `CRON_TOKEN`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`. (Telegram bot chưa tạo = deploy blocker.)
- **Decisions LOCKED:** 2 bảng (Schedule+Run) + enums (AutoPostFrequency DAILY/WEEKLY, AutoPostRunStatus **PENDING/SUCCESS/FAILED/SKIPPED**); Dokku external cron generic; FAILED chờ admin (NO auto-retry, schedule vẫn trôi); Tab trong /dang-bai; gen mới ảnh+caption mỗi fire; hết SP ảnh → SKIPPED + Telegram (throttle 1/ngày); dedup pick LRU NOT recent N ngày; notify Telegram fetch sendMessage; DRY `generateAndPublishAd` service.

## Phases

| #   | Phase                                                                                                                        | Status  | Effort | Files (own)                                                                                                                                                                                                                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------------- | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01  | Schema migration (AutoPostSchedule/Run + enums + Product relation)                                                           | ✅ done | 2h     | `prisma/schema.prisma`, migration                                                                                                                                                                                                           |
| 02  | Cron infra (generic `/api/cron/<job>` route + CRON_TOKEN auth + advisory lock + Dokku cron:add)                              | ✅ done | 3h     | `src/routes/api.cron.*.ts`, `src/server/cron-auth.server.ts`                                                                                                                                                                                |
| 03  | DRY service + Telegram (extract `generateAndPublishAd`, refactor `publishAdPost`, telegram-service)                          | ✅ done | 3h     | `src/server/auto-post-service.server.ts`, `src/server/telegram-service.server.ts`, `src/lib/marketing.functions.ts`                                                                                                                         |
| 04  | Scheduler tick logic (due query + grace 15min + dedup LRU + nextDueAt Asia/Ho_Chi_Minh + orphan-safe PENDING + dedup-in-txn) | ✅ done | 4h     | `src/server/auto-post-scheduler.server.ts`, `src/routes/api.cron.auto-post.ts`                                                                                                                                                              |
| 05  | UI tab /dang-bai (schedule CRUD form + list kill-switch + Run history + "Thử lại" + zod strict)                              | ✅ done | 4h     | `src/lib/auto-post.functions.ts`, `src/lib/types.ts`, `src/routes/dang-bai.tsx`, `src/components/marketing/auto-post-tab.tsx`, `src/components/marketing/auto-post-schedule-form.tsx`, `src/components/marketing/auto-post-run-history.tsx` |
| 06  | Tests + docs (tsc/build, unit dedup+nextDueAt+zod+sanitize, dry-run tick, docs update)                                       | ✅ done | 2h     | `src/server/__tests__/*`, `docs/system-architecture.md`, `docs/project-changelog.md`, `docs/codebase-summary.md`                                                                                                                            |

## Dependencies

```mermaid
flowchart LR
  P01[01 Schema] --> P04[04 Tick] --> P05[05 UI]
  P01 --> P02[02 Cron infra]
  P02 --> P04
  P01 --> P03[03 DRY service+TG]
  P03 --> P04
  P05 --> P06[06 Tests+docs]
  P04 --> P06
```

- Phase 01 blocks all (DB là base).
- Phase 02 + 03 song song độc lập (file ownership khác nhau), đều block 04.
- Phase 04 cần 01+02+03. Phase 05 cần 01 (CRUD schedule) + 04 (history/Thử lại). Phase 06 cuối.
- **Cross-plan:** `blockedBy: [260627-2207-facebook-ad-auto-post]` (done — pipeline R2+Buffer+Gemini tái dùng).

## Key risks (Critical — phải mitigate trong phase)

1. **Orphan R2 image trên mid-pipeline crash** → ghi `AutoPostRun status=PENDING` TRƯỚC khi gọi Buffer, finalize SUCCESS/FAILED sau (phase 04). Enum thêm `PENDING`. (scenario #12 CRITICAL)
2. **CRON_TOKEN leak** → env only, constant-time `crypto.timingSafeEqual`, POST-only, GET→404/405, không log. (phase 02; scenario #2,#36 CRITICAL)
3. **`requireAdmin` thiếu trên schedule mutations** → mọi create/update/delete server fn requireAdmin (phase 05; code review gate). (scenario #37 CRITICAL)
4. **Secret leak qua Telegram** → reuse `sanitize()` marketing; unit test regex (key/Bearer/token/secret). (phase 03+06; scenario #49 CRITICAL)
5. **Cross-schedule dedup race** → advisory lock per-tick KHÔNG chặn 2 schedule pick cùng SP; mitigate **dedup pick trong cùng `$transaction` row-lock** (`SELECT ... FOR UPDATE` candidate set) hoặc lock broader (phase 04). (scenario #41 High)

High mitigations: times empty/format zod regex (05); spam throttle max 4 times/schedule + max 3 active + 1 "hết SP" notify/ngày (04); timezone explicit Asia/Ho_Chi_Minh (04); STAFF block (05).

## Out of scope (YAGNI)

Multi-tenant · analytics dashboard · Buffer webhook · retry queue tự động · image A/B variation · edit-after-gen cho auto · multi-channel batch (1 fire = 1 channel) · Zalo integration (plan riêng) · cron init trong app (setInterval/node-cron) · Telegram chat_id từ DB (env) · cleanup AutoPostRun cron (use case riêng, tái dùng pattern phase 02).

## Validation (success criteria)

- `bunx tsc --noEmit` exit 0; `bun run build` OK.
- Dry-run tick: `dokku run crm bun src/server/auto-post-scheduler.server.ts --dry-run` → log pick SP + nextDueAt, KHÔNG gọi Buffer.
- E2E: tạo schedule → wait → post lên test FB page ≤60s trễ; Telegram nhận msg SUCCESS/FAILED/SKIPPED.
- Kill-switch `active=false` → tick skip; "Tạm dừng tất cả" → set all active=false.
- Dedup: trong N ngày không lặp SP (trừ khi hết).
- Sanitize test: msg Telegram không chứa `Bearer xxx` / `key=xxx`.

## Cook handoff

- Mỗi phase file có `## Interfaces` (Consumes/Produces) — exact signatures cho implementer + reviewer dual-verdict.
- Global Constraints block trên là binding — copy verbatim vào code comments.
- File ownership rõ (bảng trên) — KHÔNG 2 phase song song đụng cùng file.
- Env mới: thêm `.env.example` entry + `docs/system-architecture.md` External Integrations.

## Unresolved questions (xem cuối phase liên quan)

1. **Telegram bot chưa tạo** → deploy blocker (cần @BotFather + chat_id). Phase 03 mock nếu thiếu env.
2. **N cửa sổ dedup default = 14 ngày hay = `count(SP ảnh)`?** → phase 04 chốt 14 (KISS), env `AUTO_POST_DEDUP_DAYS`.
3. **Limit max times/schedule=4, max active schedules=3** → phase 05 chốt.
4. **AuditLog song song AutoPostRun** → YES (consistency manual `buffer_publish`), action `auto_post_publish`. Phase 04.
5. **"Thử lại" tạo Run mới** → YES (history đầy đủ, KHÔNG update). Phase 05.

## Red-Team Review (post-plan, hard mode)

Verdict: **GO** — 2 findings fold vào phase, 6 observational (accept).

| ID  | Sev    | Finding                                                                                                                                                                                                                                                                                                                                                                                  | Fold                            |
| --- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| F1  | Medium | **TanStack API route wiring**: `createServerFn` KHÔNG tự expose HTTP POST endpoint. Route file `api.cron.auto-post.ts` PHẢI dùng `createAPIFileRoute('/api/cron/auto-post')({ POST })` pattern (gọi `verifyCronToken`+`withAdvisoryLock`+`runAutoPostTick` trong POST handler, return `json()`). Phase 02 pseudocode thiếu route export — verify pattern vs docs/context7 lúc implement. | phase-02 Key Insight            |
| F2  | Medium | Advisory lock `pg_try_advisory_xact_lock` bigint qua Prisma 7 `$queryRaw` — chưa test binding bigint.                                                                                                                                                                                                                                                                                    | phase-02 (đã note test raw SQL) |
| F3  | High   | **"Thử lại" double-post**: admin bấm nhiều lần nhanh → 2 pipeline chạy → 2 post. Cần idempotency — lock trên scheduleId/run HOẶC disable button + check Run status=PENDING chờ.                                                                                                                                                                                                          | phase-05 Risk                   |
| F4  | Low    | Telegram env missing → notify best-effort skip (đã note unresolved #1). Phase 03 mock.                                                                                                                                                                                                                                                                                                   | accept                          |
| F5  | Low    | nextDueAt DST — VN không có DST (Asia/Ho_Chi_Minh fixed UTC+7). Đơn giản.                                                                                                                                                                                                                                                                                                                | accept                          |
| F6  | Medium | Cron mỗi phút = query+lock mỗi phút. 1 admin, ít schedule → OK. Nếu phình → batch query due.                                                                                                                                                                                                                                                                                             | accept (note)                   |
| F7  | Low    | Auto-post `shareNow` → đăng trễ thực (grace 15ph). Decision locked.                                                                                                                                                                                                                                                                                                                      | accept                          |
| F8  | Low    | Gemini token $ mỗi fire/ngày. Decision locked gen mới.                                                                                                                                                                                                                                                                                                                                   | accept (note admin)             |

**Must fix before cook:** F1 (route wiring) + F3 (retry idempotency) — đã fold vào phase 02 + 05 risk.
