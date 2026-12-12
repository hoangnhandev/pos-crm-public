# Scenario Report — Zalo Customer Care Bot

> Target: design `plans/reports/brainstormer-260627-2348-zalo-customer-care-bot.md`
> 3-state user (GUEST → PAIRING → PAIRED), zca-js socket, Gemini tool-calling, worker riêng.

## Dimensions

- **Analyzed**: 1,2,3,4,5,7,8,9,10,11,12 (11 dims)
- **Skipped**: #6 Environment (phần lớn) — bot text-only, không browser/no-JS/screen-reader áp dụng. Chỉ timezone+locale VN giữ.

## 🔴 Top finding (phát sinh từ scenario)

**`Customer.phone` KHÔNG unique** (schema hiện tại: `phone String @default("")`, chỉ `@@index([phone])`). → Pairing theo SĐT **ambiguous**: nhiều Customer cùng SĐT/default "". Phải xử lý trước khi triển khai pairing. (Scenario #24, Critical)

## Scenario Table

| #   | Dim         | Scenario                                               | Severity | Expected Behavior                                                                     |
| --- | ----------- | ------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------- |
| 1   | User Types  | Khách vãng lai chưa trong DB hỏi giá cá hồi            | Med      | Guest → `searchProducts` trả giá/tồn                                                  |
| 2   | User Types  | Số ngoài allowlist nhắn bot                            | **High** | Từ chối im lặng + log, không reply (tránh ban/crawl)                                  |
| 3   | User Types  | Đối thủ/scraper crawl toàn bộ giá liên tục             | **High** | Rate-limit + allowlist + detect burst, chặn                                           |
| 4   | User Types  | Khách VIP (tag VIP) hỏi                                | Low      | System prompt nhận diện tag, ưu tiên giọng                                            |
| 5   | Input       | Tin nhắn rỗng/whitespace/sticker                       | Low      | Ignore hoặc "bạn cần hỏi gì?"                                                         |
| 6   | Input       | Unicode tiếng Việt có dấu 2 chiều                      | Med      | Gemini encode đúng, gửi reply không lỗi dấu                                           |
| 7   | Input       | User gửi **ảnh/voice/file** (zca-js msg có attachment) | **High** | Bot nhận biết "bot chỉ nhận text" hoặc OCR sau; KHÔNG crash                           |
| 8   | Input       | SĐT đa format: 0901 / +84901 / 84901 / 090-xxx         | **High** | Normalize trước match CRM; fail rõ nếu k khớp                                         |
| 9   | Input       | Reply có emoji/markdown đặc biệt                       | Med      | zca-js style parse OK, không lỗi gửi                                                  |
| 10  | Input       | Inbound > 2000 char                                    | Med      | Đọc OK, truncate/Gemini context xử lý                                                 |
| 11  | Timing      | Double-tap: 2 tin cùng lúc 1 user                      | **High** | Dedup msgId, KHÔNG spawn 2 LLM call song song                                         |
| 12  | Timing      | **Race: 2 zaloId pair cùng 1 SĐT đồng thời**           | **Crit** | DB unique/lock, 1 win 1 fail msg rõ                                                   |
| 13  | Timing      | Gemini timeout (>30s)                                  | Med      | Typing indicator + fallback "đợi chút" hoặc retry 1 lần                               |
| 14  | Timing      | Socket Zalo rớt liên tục → retry storm                 | **High** | Exponential backoff, watchdog (gap>35s), không spin                                   |
| 15  | Timing      | User spam ping bot 10 msg/phút                         | Med      | Rate-limit per zaloId, queue                                                          |
| 16  | Scale       | 0 Customer match SĐT                                   | Med      | "Không tìm thấy KH với SĐT này" + hướng dẫn                                           |
| 17  | Scale       | Khách có 50+ đơn                                       | Med      | Summarize top-N gần nhất, không phang tất cả                                          |
| 18  | Scale       | Nhiều user nhắn burst (khuyến mãi)                     | **High** | Queue + concurrency cap, không OOM Gemini                                             |
| 19  | Scale       | `searchProducts` trả 0 / 500 kết quả                   | Med      | Top-N (vd 5), "không tìm thấy" nếu 0                                                  |
| 20  | State       | Pair nửa chừng user bỏ (không gửi SĐT)                 | Med      | Session timeout → về GUEST sau ~5ph                                                   |
| 21  | State       | **Crash giữa LLM call** → user treo không reply        | **High** | Detect no-reply, idempotent retry hoặc msg lỗi                                        |
| 22  | State       | Restart worker giữa conversation                       | **High** | Restore Zalo session + user state (zaloId map); msg user "tạm nghỉ" nếu cần           |
| 23  | State       | User muốn unpair/đổi SĐT                               | Low      | Command reset `Customer.zaloId`                                                       |
| 24  | Integrity   | **Nhiều Customer cùng SĐT (phone không unique)**       | **Crit** | Pair ambiguous → chặn hoặc yêu cầu thêm mã KH; FLAG: cần unique hoặc dùng Customer.id |
| 25  | Integrity   | 1 khách có 2 Zalo (2 zaloId 1 phone)                   | Med      | `zaloId` unique → chỉ 1 active; hoặc cho phép nhiều (bảng map)                        |
| 26  | Integrity   | SĐT normalize k khớp format lưu trong CRM              | **High** | Normalize 2 phía hoặc fuzzy match; test "09" vs "84"                                  |
| 27  | Integrity   | Customer soft-delete (active=false) còn zaloId         | Med      | Skip/đánh dấu khi resolve                                                             |
| 28  | Errors      | **DB Postgres down** khi tool gọi                      | **Crit** | Bot trả "tạm lỗi, thử lại sau" thay vì crash/rỏ rỉ lỗi kỹ thuật                       |
| 29  | Errors      | Gemini API down/quota hết                              | **High** | Fallback msg + queue retry; alert admin                                               |
| 30  | Errors      | Disk full → persist credentials Zalo fail              | Med      | Best-effort log + alert; session vẫn chạy in-memory tới restart                       |
| 31  | Errors      | Worker OOM (Gemini context lớn/nhiều conv)             | Med      | Restart auto (Dokku), giới hạn context/history length                                 |
| 32  | Auth        | Số ngoài allowlist (confirm #2)                        | **High** | Block + log                                                                           |
| 33  | Auth        | **Guest nhận tool `getActiveOrders` do bug gating**    | **Crit** | Boundary test: guest chỉ thấy searchProducts+getFaq; fail-close                       |
| 34  | Auth        | Session Zalo hết hạn (cookie expire)                   | **High** | Detect login fail → re-login QR → alert admin (không login được → bot nghỉ)           |
| 35  | Auth        | User paired nhưng Customer.active=false                | Med      | Block tra cứu, prompt liên hệ                                                         |
| 36  | Integration | **zca-js unofficial API break** (Zalo đổi protocol)    | **Crit** | Bot chết → alert + health check; vendor lock-in rủi ro (lý do swap OA sau)            |
| 37  | Integration | Gemini model deprecate/version đổi                     | Med      | Config model id, adapt function calling schema                                        |
| 38  | Integration | Migration Prisma chạy khi worker + web cùng chạy       | Med      | Deploy worker sau web; hoặc worker auto-reconnect                                     |
| 39  | Compliance  | Chat log/console chứa PII (SĐT, nợ)                    | Med      | Mask PII trong log, retention ngắn, KHÔNG log raw chat dài hạn                        |
| 40  | Compliance  | Pairing/tra cứu KHÔNG có AuditLog                      | Med      | Thêm AuditLog action (như CRM domain actions)                                         |
| 41  | Business    | Đơn CANCELLED trong `getActiveOrders`                  | Med      | Exclude hoặc group rõ "đã hủy"                                                        |
| 42  | Business    | Nợ = 0                                                 | Low      | "Bạn không có công nợ" thay vì rỗng                                                   |
| 43  | Business    | Sản phẩm active=false trong search                     | Med      | Exclude inactive mặc định                                                             |
| 44  | Business    | Tồn = 0 / âm (data lỗi)                                | Med      | "Hết hàng"; âm → cảnh báo admin (data anomaly)                                        |

## Summary

| Severity     | Count                                 |
| ------------ | ------------------------------------- |
| **Critical** | 5 (#12, #24, #28, #33, #36)           |
| **High**     | 13                                    |
| **Medium**   | 19                                    |
| **Low**      | 7                                     |
| **Total**    | **44 scenarios** across 11 dimensions |

## Critical scenarios → phải xử lý trước khi code

1. **#24 phone không unique** → pairing ambiguous. **Fix schema**: hoặc `phone` unique, hoặc pair bằng `Customer.id`/mã KH, hoặc require thêm định danh. Quyết ở phase plan.
2. **#33 tool gating fail-open** → guest lộ đơn/nợ. **Mitigation**: fail-close mặc định (state unknown = guest), unit test boundary mỗi tool.
3. **#12 race 2 zaloId pair 1 SĐT** → **Mitigation**: `Customer.zaloId @unique` + DB lock trong tx pair.
4. **#28 DB down** → **Mitigation**: try/catch mỗi tool, trả msg thân thiện VN, KHÔNG leak stack.
5. **#36 zca-js break** → **Mitigation**: health check + alert; đây là rủi ro vendor không thể triệt tiêu (lý do thiết kế `ChannelAdapter` swap OA).

## Next

- Feed Critical/High rows vào `/ck:plan` risk assessment.
- Critical #24, #33, #12 → đưa vào **security/design requirements** của plan (không phải test sau).
- Có thể chạy `/ck:predict` (persona debate) trên 5 Critical nếu muốn chốt hướng xử lý trước plan.

## Unresolved (mới phát sinh)

1. Phone pair: unique hay mã KH? (Critical #24) — cần quyết trước plan.
2. Media inbound (ảnh/voice) — MVP ignore hay OCR/STT sau? (#7) — default ignore + msg.
3. allowlist gate cho guest: block-silent hay reply-từ-chối? (#2) — default block-silent (giảm ban) + admin duyệt.
4. AuditLog pairing: độ chi tiết? (#40) — default log action `bot_pair` + `bot_lookup`.
