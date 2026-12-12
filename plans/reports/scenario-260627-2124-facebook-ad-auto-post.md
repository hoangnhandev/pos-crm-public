# Scenario Report: Facebook AI Ad Generator + Queue

**Date:** 2026-06-27 · **Target:** design `brainstormer-260627-2124-facebook-ad-auto-post.md`

Dimensions analyzed: 1,2,3,4,5,6,7,8,9,10,11,12 (all relevant — multi-integration + stateful)
Dimensions skipped: none

| #   | Dim               | Scenario                                              | Sev      | Expected Behavior                                                           |
| --- | ----------------- | ----------------------------------------------------- | -------- | --------------------------------------------------------------------------- |
| 1   | User Types        | STAFF role mở /dang-bai                               | High     | `requireAdmin()` → 403/redirect, không thấy data                            |
| 2   | User Types        | Chưa login gọi server fn                              | Critical | `getCurrentUser()` throw → redirect login                                   |
| 3   | Input Extremes    | Prompt/caption rỗng                                   | High     | Validate zod → 400, không gọi Gemini                                        |
| 4   | Input Extremes    | File upload không phải ảnh / corrupt                  | High     | Validate MIME (png/jpg/webp) → 400                                          |
| 5   | Input Extremes    | Ảnh quá lớn (>Gemini/R2 limit)                        | High     | Giới hạn size client+server → 400                                           |
| 6   | Input Extremes    | Caption unicode/emoji Việt dài (>FB limit ~63206)     | Med      | Cắt/validate độ dài, cảnh báo                                               |
| 7   | Input Extremes    | Prompt injection qua ảnh template (text ẩn)           | Low      | Admin tự kiểm soát; note rủi ro                                             |
| 8   | Timing            | 2 instance cron chạy chồng trên cùng row              | Critical | `queued→sending` FOR UPDATE → thua skip, không double-post FB               |
| 9   | Timing            | Cron + Manual flush cùng 1 row cùng lúc               | Critical | Atomic status flip → 1 bên skip                                             |
| 10  | Timing            | Gemini timeout (>30s) / R2 / Buffer timeout           | High     | Abort + error message; row→failed (queue) hoặc rollback (now)               |
| 11  | Timing            | `scheduledAt` ở quá khứ / bằng now                    | Med      | Cron xử lý như due → publish ngay                                           |
| 12  | Timing            | Clock skew server(HCM) vs cron vs Buffer UTC          | High     | Lưu `scheduledAt` UTC nhất quán; compare bằng UTC                           |
| 13  | Scale             | Queue 0 / 1 / nhiều (pagination)                      | Med      | Table phân trang, empty state                                               |
| 14  | Scale             | R2 tích lũy nhiều object orphan                       | Low      | Lifecycle rule R2 hoặc GC script (out of scope, note)                       |
| 15  | Scale             | Gemini quota / rate limit hit                         | High     | 429 → backoff + error rõ, retry bằng tay                                    |
| 16  | State Transitions | Crash giữa R2 upload và DB insert                     | High     | Orphan R2 object; cần cleanup hoặc chấp nhận (note)                         |
| 17  | State Transitions | Crash sau `sending` trước Buffer call                 | High     | Row kẹt `sending` mãi → cron/script reset `sending` cũ (>N min) về `queued` |
| 18  | State Transitions | "Đăng ngay": R2 ok, Buffer fail                       | High     | Row→failed + errMessage; R2 object ở lại (retry được)                       |
| 19  | State Transitions | Mid-flow refresh/đóng tab sau khi tạo row             | Low      | Row queued vẫn an toàn, flush bởi cron/manual                               |
| 20  | Environment       | Mobile upload ảnh lớn đường chậm                      | Med      | Progress + size guard; không block UI                                       |
| 21  | Environment       | Server timezone != HCM                                | Med      | Dùng UTC lưu trữ, format Asia/Ho_Chi_Minh khi hiển thị (pattern sẵn)        |
| 22  | Error Cascades    | Gemini safety filter refuse → trả text không ảnh      | High     | Phát hiện output không có image part → error "AI từ chối, đổi prompt"       |
| 23  | Error Cascades    | R2 public URL Buffer không fetch được                 | Critical | Bucket R2 phải public/custom domain; test Buffer fetch; log errMessage      |
| 24  | Error Cascades    | Buffer `LimitReachedError` (free plan)                | High     | Bắt union error → thông báo rõ, giữ row retry                               |
| 25  | Error Cascades    | DB down giữa flush                                    | High     | Transaction rollback; row về `queued`/`failed`, không partial               |
| 26  | Authorization     | BUFFER_API_KEY / GEMINI_API_KEY sai/hết hạn           | High     | 401 → error rõ "kiểm tra API key", không leak key                           |
| 27  | Authorization     | R2 credentials sai                                    | High     | Upload fail → error rõ, không expose secret                                 |
| 28  | Authorization     | CHANNEL_ID sai/không thuộc org                        | High     | Buffer `Channel not found` → errMessage                                     |
| 29  | Authorization     | CSRF / gọi server fn ngoài app                        | Med      | TanStack server fn + session cookie (pattern sẵn), verify origin            |
| 30  | Data Integrity    | Submit 2 lần (double) → 2 AdPost                      | Med      | Disable button + idempotency (key tạm) hoặc chấp nhận (admin)               |
| 31  | Data Integrity    | Xóa row `sent` nhưng R2 object còn                    | Low      | Orphan R2 (note GC) hoặc xóa R2 cùng lúc                                    |
| 32  | Data Integrity    | Caption encoding UTF-8 Việt Nam                       | Med      | Đảm bảo utf8 xuyên suốt DB→Buffer→FB                                        |
| 33  | Data Integrity    | Re-publish row `sent` (bấm Đăng lại)                  | High     | Chặn / confirm → tránh double-post FB                                       |
| 34  | Integration       | Buffer GraphQL contract drift / field đổi             | Med      | Graceful parse, log raw error                                               |
| 35  | Integration       | Gemini model id `gemini-2.5-flash-image` bị deprecate | Med      | Verify id; isolbe model name vào env/config                                 |
| 36  | Integration       | FB reject ảnh qua Buffer (policy AI)                  | Med      | Lỗi từ Buffer surface; note khai báo AI                                     |
| 37  | Compliance        | Không log audit tạo/đăng bài (pattern AuditLog sẵn)   | Med      | logAudit() khi create/publish/flush                                         |
| 38  | Compliance        | Ảnh AI chưa khai báo trên FB                          | Low      | Note UI + gợi ý hashtag AI trong caption                                    |
| 39  | Business Logic    | Xóa/Sửa row đang `sending`                            | High     | Chặn edit/delete khi status=sending                                         |
| 40  | Business Logic    | Sửa caption sau khi queued + scheduledAt              | Med      | Cho edit caption khi queued, lock khi sent                                  |
| 41  | Business Logic    | `scheduledAt` null vs set — ngữ nghĩa flush           | Med      | null=publish asap (manual/cron kế); set=đợi due                             |

## Summary

- Critical: 5 (auth bypass, double-post FB x2, R2 fetch fail, sending-stuck variant)
- High: 16
- Medium: 14
- Low: 6
- Total: 41 scenarios across 12 dimensions

## Top risks → feed /ck:plan

1. Double-post FB khi cron/manual/concurrent → **atomic `queued→sending` FOR UPDATE + recovery stale sending** (Critical).
2. R2 URL Buffer không fetch → **bắt buộc R2 public bucket/custom domain, test fetch** (Critical).
3. Gemini safety refuse / trả text → **detect image part thiếu** (High).
4. Crash giữa các bước → **transaction + orphan cleanup policy** (High).
5. API key sai/timeout → **error rõ per-step, không leak secret** (High).

## Unresolved

- Cron interval cụ thể (5/15/30 min)? ảnh staleness `sending`.
- R2 r2.dev vs custom domain?
- GC orphan R2 object: lifecycle rule hay script?
- Cho re-publish row sent hay chặn hẳn?
