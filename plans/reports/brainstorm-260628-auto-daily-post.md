# Brainstorm — Tự động đăng hằng ngày (Auto-Daily Post)

**Date:** 2026-06-28 · **Status:** Design đã chốt, chờ approval tạo plan · **Verdict:** CAUTION→GO

## Problem statement

Admin muốn tự động đăng quảng cáo Facebook hằng ngày mà không cần vào `/dang-bai` thủ công mỗi lần. Flow: pick 1 SP (chống dedup, có ảnh) → chạy pipeline ad hiện tại → đăng. Cấu hình linh hoạt tần suất/ngày/giờ. Notify Telegram OK/fail.

**Hiện trạng:** pipeline marketing (`marketing.functions.ts`: Gemini→LLM→R2→Buffer) là fire-and-forget, **KHÔNG DB, KHÔNG cron**. Phải thêm cả 2 + Telegram.

## Quyết định đã chốt (consensus)

| Quyết định     | Chọn                                    | Lý do                                                  |
| -------------- | --------------------------------------- | ------------------------------------------------------ |
| DB schema      | **2 bảng Schedule + Run**               | Dedup query có index nhanh, tách cấu hình vs lịch sử   |
| Scheduler      | **Dokku external cron → HTTP endpoint** | Dùng chung cho nhiều cron sau này (cleanup auditlog,…) |
| Retry khi fail | **FAILED chờ admin + Telegram**         | AI non-deterministic, tránh spam/retry ngầm            |
| UI placement   | **Tab trong `/dang-bai`**               | Gần flow đăng, tái dùng component                      |
| Gen content    | **Gen mới ảnh + caption mỗi lần**       | Nội dung tươi                                          |
| Hết SP ảnh     | **Skip + báo admin**                    | Tránh lặp nội dung cũ                                  |

## Data flow

```mermaid
flowchart TD
    UI["Admin cấu hình schedule (/dang-bai tab Tự động)"] --> DB[("AutoPostSchedule")]
    DOKKU["Dokku cron: curl /api/cron/auto-post mỗi phút"] --> EP["API route + X-Cron-Token"]
    EP --> LOCK{"pg advisory lock"}
    LOCK --> DUE["Query schedule WHERE nextDueAt <= now (+grace 15ph) AND active"]
    DUE -->|có| PICK["Anti-dedup: SP có ảnh, LRU (NOT recent N ngày)"]
    DUE -->|không| END[return 200]
    PICK -->|có SP| SVC["generateAndPublishAd (DRY service)<br/>Gemini ảnh + LLM caption + R2 + Buffer"]
    PICK -->|hết| SKIP["AutoPostRun SKIPPED + Telegram"]
    SVC -->|OK| OK["Run SUCCESS + Telegram + tính nextDueAt"]
    SVC -->|fail| FAIL["Run FAILED (sanitize) + Telegram + vẫn tính nextDueAt"]
```

## 1. DB schema (Prisma)

```prisma
enum AutoPostFrequency { DAILY WEEKLY }
enum AutoPostRunStatus { SUCCESS FAILED SKIPPED }

model AutoPostSchedule {
  id         Int                @id @default(autoincrement())
  channelId  String              // Buffer Facebook channel id
  prompt     String              // template prompt Gemini (style ad)
  frequency  AutoPostFrequency
  daysOfWeek Int[]               // 0=CN..6=T7; rỗng = tất cả (DAILY)
  times      String[]            // ["08:00","12:00","18:00"] HH:mm local
  active     Boolean            @default(true)  // kill-switch
  nextDueAt  DateTime?          // app tính sau mỗi fire
  lastRunAt  DateTime?
  createdBy  Int
  createdAt  DateTime           @default(now())
  runs       AutoPostRun[]
  @@index([active, nextDueAt])
}

model AutoPostRun {
  id         BigInt            @id @default(autoincrement())
  scheduleId Int
  schedule   AutoPostSchedule  @relation(fields:[scheduleId],references:[id],onDelete:Cascade)
  productId  Int
  product    Product           @relation(fields:[productId],references:[id])
  status     AutoPostRunStatus
  postId     String?           // Buffer post id (SUCCESS)
  imageUrl   String?           // R2 url ảnh ad
  error      String?           // sanitize (FAILED)
  createdAt  DateTime          @default(now())
  @@index([scheduleId, createdAt])
  @@index([productId, createdAt])  // dedup query
}
```

Note: `Product` cần thêm `runs AutoPostRun[]` relation.

## 2. Cron hạ tầng dùng chung (Dokku external)

- **API route** (TanStack Router, return JSON không render): `src/routes/api.cron.auto-post.ts`
  - `POST /api/cron/auto-post` header `X-Cron-Token: <CRON_TOKEN>` (env random)
  - Verify token → advisory lock → tick logic → return `{processed:n}`
  - Tương lai: `/api/cron/cleanup-audit` etc. cùng token.
- **Dokku cron** (config 1 lần):
  ```bash
  dokku cron:add crm "* * * * *" \
    "curl -fsS -X POST http://localhost:\$PORT/api/cron/auto-post -H \"X-Cron-Token: \$CRON_TOKEN\""
  ```
- **Auth**: CRON_TOKEN env, kiểm tra `===` constant-time, không log. Không dùng session (cron không có).
- **Advisory lock**: `pg_try_advisory_xact_lock(hash('auto-post-tick'))` trong handler → chống chồng nếu cron chạy chậm >1ph.

## 3. Pipeline tái sử dụng (DRY)

Extract logic từ `marketing.functions.ts` ra service dùng chung:

- `src/server/auto-post-service.server.ts` → `generateAndPublishAd({channelId, productId, prompt})`
  - Fetch ảnh SP từ R2 (có sẵn `getProductAdImage` logic) → Gemini gen ảnh → LLM caption → R2 upload → Buffer createPost (shareNow)
  - Return `{postId, imageUrl}`
- `publishAdPost` (manual) + auto đều gọi service này → DRY.

## 4. Anti-dedup

- Pick SP mỗi fire: `active=true AND imageUrl IS NOT NULL AND id NOT IN (SELECT productId FROM AutoPostRun WHERE createdAt > now()-N days AND status IN (SUCCESS,SKIPPED)) ORDER BY lastRunAt NULLS FIRST LIMIT 1` → LRU.
- N = configurable (default 14 ngày hoặc = `count(SP ảnh)`).
- Hết SP → `AutoPostRun status=SKIPPED` + Telegram + vẫn tính nextDueAt.

## 5. Retry policy (FAILED chờ admin)

- Fail → `AutoPostRun status=FAILED` (error sanitize) + Telegram + **vẫn tính nextDueAt** (lịch trôi, không kẹt, không retry ngầm).
- Admin xem tab, bấm **"Thử lại"** (manual: gọi lại pipeline, productId đã pick hoặc pick mới).

## 6. Telegram notify

- `src/server/telegram-service.server.ts` — `fetch https://api.telegram.org/bot<TOKEN>/sendMessage`
- Env: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (chưa có — **prerequisite**).
- Msg: SUCCESS (tên SP + giờ) / FAILED (sanitize) / SKIPPED (hết SP ảnh cần thêm).
- Cap 4096 chars, sanitize secret (giống `sanitize()` marketing).

## 7. UI — Tab trong `/dang-bai`

- Tabs: "Đăng thủ công" (form hiện tại) | "Tự động hằng ngày".
- Tab Tự động:
  - Form cấu hình schedule: channel `<Select>`, prompt, frequency (DAILY/WEEKLY), daysOfWeek (checkbox T2–CN), times (multi time picker HH:mm).
  - Danh sách schedule: active toggle (**kill-switch**), edit, xóa, hiển thị nextDueAt.
  - Lịch sử `AutoPostRun` gần đây (status badge + nút **"Thử lại"** cho FAILED).
  - Nút **"Tạm dừng tất cả"** khẩn (set active=false toàn bộ).

## Multi-Persona Verdict

- **Architect GO**: reuse pipeline, endpoint generic cho nhiều cron, advisory lock future-proof.
- **Security CAUTION→OK**: requireAdmin tạo schedule, CRON_TOKEN constant-time, sanitize secret trong Telegram, chat_id từ env (không user-input), advisory lock.
- **Performance GO**: tick 1 phút lightweight; pipeline Gen async fire-and-forget; lock short txn.
- **UX GO**: cấu hình 1 lần, xem lịch sử, Telegram báo, kill-switch.
- **Devil's Advocate CAUTION→OK**: AI kém → kill-switch + admin xem lịch sử + FAILED chờ admin; Buffer/Gemini down → skip+notify không retry.

## Risk summary

| Risk                         | Severity                | Mitigation                                         |
| ---------------------------- | ----------------------- | -------------------------------------------------- |
| Chưa có Telegram bot/chat_id | Medium (blocker deploy) | Prerequisite: @BotFather + chat_id                 |
| CRON_TOKEN leak              | High                    | Env only, constant-time check, không log           |
| Double-fire (cron chậm)      | Low                     | pg advisory lock                                   |
| AI content kém lên FB        | Medium                  | kill-switch + FAILED chờ admin + lịch sử review    |
| Hết SP ảnh liên tục          | Low                     | SKIPPED + Telegram, admin thêm SP                  |
| nextDueAt sai timezone       | Medium                  | Lưu times local, compute UTC rõ (Asia/Ho_Chi_Minh) |

## Env mới cần thêm

- `CRON_TOKEN` (random secret, dùng chung mọi cron endpoint)
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`

## Success metrics

- Cấu hình schedule 1 lần → đúng giờ tự đăng (độ trễ ≤ 60s).
- Dedup: trong N ngày không lặp SP (trừ khi hết).
- Telegram nhận msg mỗi lần OK/fail/skip.
- Kill-switch dừng trong <1 phút.
- FAILED hiện rõ trong lịch sử + bấm "Thử lại" được.

## Unresolved questions

1. Telegram bot đã tạo chưa? (blocker deploy — cần @BotFather + chat_id)
2. N (cửa sổ dedup) default = 14 ngày hay = `count(SP ảnh)`?
3. Timezone: times lưu local Asia/Ho_Chi_Minh (mặc định) — OK?
4. Multi time/ngày: 1 schedule có nhiều `times` → mỗi giờ = 1 fire riêng (đã design). Confirm?
5. Limit: có nên giới hạn số schedule active max (vd 3) tránh spam không?

```

```
