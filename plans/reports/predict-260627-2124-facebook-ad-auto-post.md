# Prediction Report: Facebook AI Ad Generator + Queue

**Date:** 2026-06-27 · **Proposal:** design `brainstormer-260627-2124-facebook-ad-auto-post.md`

## Verdict: CAUTION

Thiết kế khả thi, pattern outbox/queue đúng đắn — NHƯNG Devil's Advocate phát hiện **1 assumption chịu tải** (cần DB-queue) mà nếu xét lại sẽ **loại bỏ 5 rủi ro Critical timing** + ~50% code. Cần user xác nhận lại quyết định DB-queue trước khi code.

## Agreements (all 5 personas align)

- Mọi gọi API ngoài = server-side `.server.ts` (không leak key vào client bundle). TanStack tree-shake đảm bảo.
- `requireAdmin()` trên mọi server fn (single-admin CRM, STAFF chặn).
- **Preview trước khi publish** = cổng duyệt an toàn (giữ).
- **Error messaging từng bước** — 3 service (Gemini/R2/Buffer) fail khác nhau, phải báo CHÍNH XÁC bước nào.
- Host ảnh (R2) là **bắt buộc** — Buffer chỉ nhận URL, Gemini chỉ trả base64. Không thể tránh.
- Cho DB-queue: **atomic `queued→sending` (FOR UPDATE) + recovery row `sending` kẹt** là bắt buộc.
- `logAudit()` khi create/publish/flush (pattern sẵn).
- **Cap size** base64 upload (chống memory DoS + timeout).

## Conflicts & Resolutions

| Topic                                           | Architect                         | Security                                                  | Performance                                 | UX                               | Devil's Advocate                                                                                                                                                                                               | Resolution                                                                                                                                                                                                                                                                               |
| ----------------------------------------------- | --------------------------------- | --------------------------------------------------------- | ------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **DB-queue + cron vs Buffer native scheduling** | Outbox pattern đúng, fit codebase | Queue = audit trail tốt hơn                               | Cron=batch, OK nếu cap                      | Xem/sửa/retry trong app tiện hơn | **CHALLENGE**: Buffer đã có `customScheduled`+`dueAt` → DB-queue+cron = tái chế bài toán lập lịch phân tán, tái tạo 5 rủi ro Critical (double-post, sending-kẹt, recovery, orphan, clock-skew). ~50% code thừa | **CAUTION**: User phải xác nhận lại. Nếu chỉ cần "đăng ngay / đăng lúc X" → **Buffer native** đơn giản hơn nhiều, bỏ hết cron/recovery. Nếu cần "draft chờ duyệt + retry control + audit" (Buffer free plan KHÔNG có draft thật) → **giữ DB-queue** nhưng chấp nhận phức tạp + mitigate. |
| Sync ~30s vs async gen                          | OK ban đầu                        | —                                                         | Timeout gần 60s nginx, риск khi Gemini cold | Muốn async (UX tốt hơn)          | Sync = đơn giản hơn                                                                                                                                                                                            | Bắt đầu **sync + loading UI rõ + timeout rộng**; nếu timeout lặp → tách async (poll) sau. Document fallback.                                                                                                                                                                             |
| R2 public exposure                              | Hậu cần cần                       | URL public = ai có link xem được ảnh (nhạy感 pre-launch?) | —                                           | —                                | Ads rồi cũng public trên FB                                                                                                                                                                                    | Dùng **object key UUID không đoán được** + chấp nhận (ads vốn public). Alt text cho a11y.                                                                                                                                                                                                |

## Risk Summary

| Risk                                                       | Severity | Mitigation                                                                  |
| ---------------------------------------------------------- | -------- | --------------------------------------------------------------------------- |
| DB-queue là over-engineering nếu chỉ cần schedule đơn giản | **High** | Xác nhận lại nhu cầu; cân nhắc Buffer `customScheduled` native (bỏ cron/DB) |
| Double-post FB (cron chồng / cron+manual / concurrent)     | Critical | `queued→sending` FOR UPDATE + recovery sending-cũ                           |
| Row kẹt `sending` mãi sau crash                            | High     | Cron/script reset `sending` >N phút về `queued`                             |
| Sync request ~30s → timeout nginx 60s (Gemini cold)        | High     | Loading UI + timeout rộng; fallback async                                   |
| R2 URL Buffer không fetch (bucket chưa public)             | Critical | Bắt buộc R2 public/custom domain; **test Buffer fetch** trước khi ship      |
| Gemini safety refuse → trả text không ảnh                  | High     | Detect thiếu image part → err "đổi prompt"                                  |
| Base64 lớn → memory DoS / payload lớn                      | High     | Cap size client+server (~8MB)                                               |
| API key leak / R2 predictable key                          | High     | `.server.ts` only + UUID key, không log secret                              |
| Re-publish row `sent` → double-post FB                     | High     | Chặn/confirm khi status=sent                                                |
| Cron là process riêng → phải bootstrap Prisma+env đúng     | Medium   | Theo pattern `scripts/*.ts` (tsx) sẵn; test độc lập                         |

## Recommendations

1. **[QUYẾT ĐỊNH TRỌNG TÂM] Xác nhận lại DB-queue.** Trả lời: bạn có cần "draft chờ duyệt + retry + audit trong app" không? Nếu KHÔNG (chỉ "đăng ngay / đăng lúc X") → đổi sang **Buffer native scheduling** (`mode: customScheduled`, `dueAt`), bỏ bảng AdPost + cron + recovery → đơn giản gấp đôi, mất hết 5 rủi ro Critical timing. Đây là đòn bẩy lớn nhất.
2. **Nếu giữ DB-queue**: atomic flip + recovery sending + cap batch cron + object key UUID — bắt buộc, không option.
3. **Test R2→Buffer fetch trước** (spike 1 buổi): upload 1 ảnh R2, gọi Buffer createPost xem có nhận URL không. De-risk Critical #5 sớm trước khi build full UI.
4. **Error messaging per-step** trong server fn: bắt error từng bước (Gemini/R2/Buffer), lưu `errorMessage` cụ thể, surface lên UI.
5. **Model id Gemini** verify (`gemini-2.5-flash-image` vs preview id) + đưa vào env/config để dễ đổi.
6. **Audit + alt text**: `logAudit()` + input altText (Buffer yêu cầu, bonus a11y).

## STOP triggers check

- Security auth bypass? → Không (requireAdmin + server-side keys).
- Architect incompatibility? → Không (outbox fit codebase).
- Performance unacceptable no workaround? → Không (sync+timeout, async fallback).
- Devil's Advocate false assumption invalidating whole approach? → **Không toàn bộ** — chỉ sub-component queue bị nghi vấn, approach tổng (Gemini→R2→publish) vẫn valid → CAUTION, không STOP.

## Unresolved

- Quyết định #1 (DB-queue vs native scheduling) — cần user.
- Cron interval + ngưỡng "sending-cũ" reset (N phút).
- R2 r2.dev vs custom domain.
- Có log ảnh "Đăng ngay" (status=sent) vào DB hay fire-forget?
