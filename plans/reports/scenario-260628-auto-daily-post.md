# Scenario Report: Tự động đăng hằng ngày (Auto-Daily Post)

**Target:** feature auto-daily post (design: `plans/reports/brainstorm-260628-auto-daily-post.md`)
**Components:** AutoPostSchedule/Run DB, cron endpoint + CRON_TOKEN, advisory lock, anti-dedup pick, pipeline reuse (Gemini+LLM+R2+Buffer), Telegram notify, UI tab /dang-bai, FAILED+retry.

**Dimensions analyzed:** all 12 (stateful + multi-integration feature)
**Dimensions skipped:** none (mỗi dim có ≥1 edge case thực)

| #   | Dim               | Scenario                                              | Sev      | Expected Behavior                                                                                     |
| --- | ----------------- | ----------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------- | ------------------------ |
| 1   | User Types        | Cron endpoint gọi KHÔNG có session (system)           | High     | Auth bằng `X-Cron-Token` env, KHÔNG require session. Sai → endpoint chết.                             |
| 2   | User Types        | STAFF mở /dang-bai tab "Tự động"                      | High     | `requireAdmin()` → 403. Đăng schedule phải chặn.                                                      |
| 3   | User Types        | Scanner quét `POST /api/cron/auto-post` không token   | Critical | 401, không leak cấu trúc error, rate-limit IP.                                                        |
| 4   | User Types        | Admin pick channel không thuộc org Buffer             | Medium   | Validate ownership trước khi lưu schedule.                                                            |
| 5   | Input Extremes    | `prompt` empty/toàn whitespace                        | Medium   | Reject tại zod (min length) → 400. Tránh Gemini rác.                                                  |
| 6   | Input Extremes    | `prompt` unicode VN dài > token limit Gemini          | Medium   | Giới hạn max chars (vd 2000), trim.                                                                   |
| 7   | Input Extremes    | `times=[]` (không giờ nào)                            | High     | Reject: schedule không bao giờ fire → silent. Phải có ≥1 time.                                        |
| 8   | Input Extremes    | `times` format sai ("25:99","8am")                    | High     | zod regex `^([01]\d                                                                                   | 2[0-3]):[0-5]\d$` → 400. |
| 9   | Input Extremes    | `daysOfWeek` chứa giá trị ngoài 0-6                   | Medium   | zod `array(int 0-6)` → reject.                                                                        |
| 10  | Input Extremes    | `channelId` rỗng/sai format Buffer                    | Medium   | Validate non-empty; Buffer trả error → FAILED rõ.                                                     |
| 11  | Timing            | 2 cron tick chồng (handler >1ph)                      | High     | `pg_advisory_xact_lock` chặn double-fire.                                                             |
| 12  | Timing            | Server restart giữa pipeline (R2 ok, Buffer chưa gọi) | Critical | Orphan R2 image, không có Run → silent leak. Cần: ghi Run PENDING trước, finalize sau.                |
| 13  | Timing            | Server down đúng giờ fire, up lại sau 5ph             | Medium   | Grace window 15ph → vẫn fire. Quá 15ph → skip lượt + Telegram.                                        |
| 14  | Timing            | Multiple schedule fire cùng giờ (song song)           | Medium   | Xử lý tuần tự hoặc check Buffer rate limit.                                                           |
| 15  | Timing            | 1 schedule có times sát (08:00, 08:01)                | High     | Dedup anti-trùng SP cross-time trong cùng ngày.                                                       |
| 16  | Timing            | DST/UTC offset sai khi compute nextDueAt              | Medium   | Lưu times local Asia/Ho_Chi_Minh, convert UTC rõ.                                                     |
| 17  | Scale             | 0 SP có ảnh + nhiều times/ngày                        | High     | Mỗi time = 1 Telegram "hết SP" → spam. Throttle: 1 notify "hết SP"/ngày.                              |
| 18  | Scale             | 0 schedule active                                     | Low      | Tick no-op return 200.                                                                                |
| 19  | Scale             | AutoPostRun phình to (năm sau)                        | Medium   | Query dedup cần index `[productId,createdAt]` (đã design) + cleanup cron.                             |
| 20  | State Transitions | First fire: `nextDueAt=null` ban đầu                  | High     | Tạo schedule → compute nextDueAt ngay (không đợi tick).                                               |
| 21  | State Transitions | Admin xóa schedule giữa fire                          | Medium   | Run orphan? Cascade delete hay giữ Run lịch sử. Quyết: giữ Run (historical).                          |
| 22  | State Transitions | Admin deactivate (kill-switch) giữa fire              | Medium   | Fire đang chạy hoàn thành (best-effort), không abort.                                                 |
| 23  | State Transitions | "Thử lại" FAILED                                      | Medium   | Tạo Run mới (history đầy đủ) vs update. Quyết: tạo mới, không duplicate logic.                        |
| 24  | State Transitions | Crash sau Run FAILED, trước Telegram                  | Low      | Run FAILED OK (DB committed), Telegram miss → acceptable (post state > notify).                       |
| 25  | Environment       | Server timezone = UTC, admin nghĩ VN                  | High     | Luôn render/store times theo Asia/Ho_Chi_Minh explicit, không phụ thuộc server TZ.                    |
| 26  | Environment       | Cron container không resolve `$PORT`                  | High     | Dokku cron phải dùng `http://localhost:$PORT`; test config sau deploy.                                |
| 27  | Environment       | Mobile UI form cấu hình phức tạp                      | Low      | Responsive tabs/daysOfWeek checkbox grid.                                                             |
| 28  | Error Cascades    | Gemini down/timeout                                   | Medium   | FAILED + Telegram, lịch trôi.                                                                         |
| 29  | Error Cascades    | LLM caption down                                      | Medium   | FAILED + Telegram.                                                                                    |
| 30  | Error Cascades    | R2 upload down                                        | Medium   | FAILED + Telegram, không orphan (Run PENDING pattern).                                                |
| 31  | Error Cascades    | Buffer down / 5xx                                     | Medium   | FAILED + Telegram, retry manual.                                                                      |
| 32  | Error Cascades    | DB down khi tick                                      | Medium   | Endpoint 500, cron retry 1ph sau. Không silent.                                                       |
| 33  | Error Cascades    | Telegram down                                         | Low      | Notify best-effort, KHÔNG block post. Log miss.                                                       |
| 34  | Error Cascades    | Buffer rate limit (LimitReachedError) nhiều schedule  | Medium   | Catch union type, FAILED rõ "rate limit".                                                             |
| 35  | Authorization     | `CRON_TOKEN` sai                                      | High     | 401 constant-time compare, không leak.                                                                |
| 36  | Authorization     | `CRON_TOKEN` leak vào git/log                         | Critical | Env only, KHÔNG log, rotate capability.                                                               |
| 37  | Authorization     | Server fn tạo schedule thiếu `requireAdmin`           | Critical | Code review gate: mọi schedule mutation phải requireAdmin.                                            |
| 38  | Authorization     | Public GET endpoint index search engine               | Low      | GET trả 404/405, POST-only.                                                                           |
| 39  | Data Integrity    | Product deactivate (active=false) giữa schedule       | Medium   | Pick skip SP đó (query `active=true`).                                                                |
| 40  | Data Integrity    | Product `imageUrl` set null sau khi schedule          | Medium   | Pick skip (query `imageUrl IS NOT NULL`).                                                             |
| 41  | Data Integrity    | 2 schedule cùng pick 1 SP (cross-schedule race)       | High     | Advisory lock per-tick KHÔNG chặn cross-schedule. Cần dedup read within same txn hoặc lock broader.   |
| 42  | Data Integrity    | Channel disconnect Buffer (token expire)              | Medium   | createPost 401 → FAILED + Telegram "reconnect Buffer".                                                |
| 43  | Integration       | Buffer GraphQL schema drift (field đổi)               | Medium   | createPost fail → FAILED; monitor Buffer changelog.                                                   |
| 44  | Integration       | Gemini model deprecate (gemini-3-flash-image retire)  | Medium   | Gen fail → FAILED; model configurable.                                                                |
| 45  | Integration       | Telegram API change sendMessage schema                | Low      | Notify fail silently (best-effort).                                                                   |
| 46  | Compliance        | PII trong prompt (admin ghi tên KH/sđt)               | High     | Caption lên FB + Telegram → leak. Cảnh báo UI, không block (admin responsibility).                    |
| 47  | Compliance        | Auto-post SUCCESS không ghi AuditLog                  | Medium   | Chỉ AutoPostRun. Quyết: log AuditLog `auto_post_publish` song song (consistency với manual).          |
| 48  | Compliance        | AutoPostRun lưu mãi (retention)                       | Low      | Cleanup cron (chính use case tương lai "nhiều cron").                                                 |
| 49  | Compliance        | Sanitize bug → secret lên Telegram                    | Critical | Reuse `sanitize()` marketing; test regex key/Bearer/token.                                            |
| 50  | Business Logic    | `nextDueAt` giờ đã qua → fire ngay khi tạo            | Medium   | UX: tạo schedule giờ quá khứ → fire ngay hay sang ngày? Quyết: sang lần kế tiếp (không fire quá khứ). |
| 51  | Business Logic    | WEEKLY + `daysOfWeek=[]`                              | High     | Reject hoặc = all. Quyết: reject (phải chọn ≥1 ngày cho WEEKLY).                                      |
| 52  | Business Logic    | Dedup N=0 (config sai)                                | Medium   | Validate N ≥ 1; default 14.                                                                           |
| 53  | Business Logic    | Admin set 24 times/ngày → spam FB                     | High     | Limit max times/schedule (vd 4) + warn. Buffer/FB có thể block.                                       |
| 54  | Business Logic    | "Thử lại" khi SP đã deactivate                        | Medium   | Pick SP mới hoặc FAILED rõ "SP không còn khả dụng".                                                   |
| 55  | Business Logic    | Kill-switch `active=false` nhưng nextDueAt quá khứ    | Low      | Tick skip active=false → không fire. OK.                                                              |

### Summary

- **Critical: 5** (orphan R2 crash, scanner no-auth, CRON_TOKEN leak, requireAdmin missing, sanitize secret leak)
- **High: 16** (cron auth, STAFF block, times empty/format, dedup cross-schedule race, spam FB, timezone, etc.)
- **Medium: 24**
- **Low: 10**
- **Total: 55 scenarios across 12 dimensions**

### Top risks phải xử lý trong plan (Critical + High trọng yếu)

1. **Orphan R2 on mid-pipeline crash** → pattern: ghi Run `PENDING` trước khi gọi Buffer, finalize sau (Critical).
2. **CRON_TOKEN security** → env only, constant-time compare, no log, POST-only endpoint (Critical).
3. **`requireAdmin` on all schedule mutations** + endpoint token (Critical/High).
4. **Sanitize secret trong Telegram** → reuse `sanitize()`, test regex (Critical).
5. **Cross-schedule dedup race** → advisory lock broadened hoặc dedup trong cùng txn (High).
6. **Input validation** times/daysOfWeek/frequency (zod strict) (High).
7. **Spam throttle**: max times/schedule + 1 notify "hết SP"/ngày (High).
8. **Timezone explicit** Asia/Ho_Chi_Minh cho times (High).

### Unresolved (cần quyết trong plan)

- Run `PENDING` pattern: thêm enum value `PENDING`? (cho #12 orphan)
- "Thử lại" tạo Run mới hay update? (chốt #23: tạo mới)
- AuditLog song song AutoPostRun hay chỉ Run? (chốt #47: song song `auto_post_publish`)
- Limit max times/schedule = 4? max active schedules = 3? (chốt #53)
