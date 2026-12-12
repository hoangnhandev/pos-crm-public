# Prediction Report — Zalo Customer Care Bot

> 5 personas (Architect, Security, Performance, UX, Devil's Advocate) analyzed design `brainstormer-260627-2348` + scenarios `scenario-260627-2352` independently, then debated.

## Verdict: ⚠️ CAUTION

Không GO (quá nhiều giả định chưa kiểm chứng + kênh bannable + pairing broken). Không STOP (mọi Critical đều có mitigation khả thi; không có vấn đề không thể giải quyết). **Tiếp tục CHỈ KHI** đáp ứng 4 điều kiện bắt buộc (mục Recommendations).

---

## Agreements (4+ personas đồng ý)

1. **Worker process tách rời là ĐÚNG** — socket zca-js không thể sống trong nitro request/response. Architect/Security/Performance/DA đều xác nhận. Không premature.
2. **Tool-calling > RAG cho số liệu VND** — RAG hallucinate giá/tồn/nợ, phải re-embed. Performance/Security/DA/Architect đồng ý. Chọn đúng.
3. **Read-only MVP đúng scope** — write qua LLM trên kênh bannable = liều. Architect/Security/DA đồng ý.
4. **`Customer.phone` KHÔNG unique = pairing BROKEN (xác nhận bằng schema line 178)** — `phone String @default("")` chỉ index, default rỗng → nhiều KH trùng ""/trùng SĐT. Security + DA xác nhận độc lập. **Phải bỏ pairing-theo-phone-only.**
5. **zca-js personal = kênh bannable = điểm yếu nhất, ít kiểm soát nhất** — Security (cred takeover), DA (channel dies), Architect (weakest coupling), Performance (send-rate). Đồng thuận đây là rủi ro structural.

---

## Conflicts & Resolutions

| Topic                            | Architect                           | Security                                 | Performance           | UX                               | Devil's Advocate                      | Resolution                                                                                                                                               |
| -------------------------------- | ----------------------------------- | ---------------------------------------- | --------------------- | -------------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Personal vs OA**               | OK MVP, adapter swap sau            | personal structural risk                 | OK                    | personal = trust gap khi xin SĐT | **channel dies, swap=cope (re-pair)** | DA+Sec+UX thắng: validate demand → nếu thật → **OA**. Personal = experiment dùng một lần, KHÔNG kênh "24/7". Adapter KHÔNG giải quyết re-pair migration. |
| **LLM vs menu/keyword**          | trung lập                           | OK                                       | OK với LLM            | menu nhanh/ rẻ cho 80%           | **LLM sai cho MVP**                   | **Hybrid**: fast-path deterministic (giá/giờ/địa chỉ) + LLM chỉ cho đơn/nợ/ambigu. Giải latency + DA + UX.                                               |
| **ChannelAdapter (YAGNI)**       | **drop MVP** (1 impl, OA speculate) | —                                        | —                     | —                                | —                                     | Architect thắng: **drop MVP**, extract sau KHI OA committed.                                                                                             |
| **Pairing: phone vs token/code** | state phải DB-backed                | **PHẢI token/order-code** (phone broken) | —                     | friction tăng drop-off           | **pair theo mã KH/order code**        | Sec+DA thắng (phone broken = fact, k phải trade-off): **pair theo order code DH-NNNN** (KH đã có hóa đơn, 0 friction) hoặc admin PIN. Reject phone="".   |
| **State persistence**            | **PHẢI DB** (correctness)           | default unknown→GUEST fail-close         | in-process OK với cap | —                                | —                                     | Architect thắng: **DB BotSession table**, default GUEST. Mid-pairing reset = correctness issue k phải UX.                                                |

---

## Risk Summary (gộp Critical/High từ 5 personas)

| Risk                                                          | Sev      | Mitigation (concrete)                                                                                                                                |
| ------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Demand chưa kiểm chứng** (giả định "24/7", "giảm tải")      | **Crit** | Admin log intent/volume DM 2 tuần. <15-20 lookup/ngày → abandon. Gate rẻ nhất.                                                                       |
| **Phone pairing identity hijack** (phone="" squat, trùng SĐT) | **Crit** | Bỏ phone-only. Pair theo **order code DH-NNNN** + optional PIN. tx + `FOR UPDATE`.                                                                   |
| **Tool gating fail-open** → guest lộ đơn/nợ khách khác        | **Crit** | Fail-close **trong mỗi handler**: assert `state===PAIRED && session.customerId`. Query bound server-side. Tool allowlist per turn. Boundary test CI. |
| **Kênh bannable cho "24/7"**                                  | **Crit** | Demand thật → Zalo OA. Personal = disposable. Adapter k cứu re-pair.                                                                                 |
| **Race 2 zaloId pair 1 identity**                             | High     | `zaloId @unique` + tx lock.                                                                                                                          |
| **Prompt injection** (user text + stored note/name)           | High     | Revalidate server-side; tool allowlist per turn; fence/sanitize tool output; state+identity trong system prompt only.                                |
| **Cred file `{imei,cookie,userAgent}` = takeover**            | High     | File 0600, path riêng; **exclude khỏi backup offsite** hoặc GPG key riêng; rotation runbook (chỉ re-login device mới).                               |
| **PII/debt trong logs**                                       | High     | `redact()` tại logger (mask phone/amount/address/note). KHÔNG log full Gemini prompt prod. Retention chat log N ngày.                                |
| **Media inbound (ảnh/voice ~30%+ Zalo VN)**                   | High     | ACK, KHÔNG silent ignore. Voice→"gõ chữ"; photo→vision OCR hoặc "mô tả".                                                                             |
| **Gemini latency 2-8s**                                       | High     | Fast-path non-LLM top intents; interim msg "đang kiểm tra..." 1.5s; dedup <800ms.                                                                    |
| **Send-rate ban (chunk nhiều sendMessage)**                   | High     | Delay 400-800ms/giữa chunk; chunk ≤800 char mobile; coalesce; monitor send error.                                                                    |
| **PG pool contention** (web+worker)                           | Med      | `connection_limit` explicit; hoặc PgBouncer. Monitor `pg_stat_activity`.                                                                             |
| **State loss mid-pairing (restart)**                          | Med      | DB `BotSession`; default unknown→GUEST fail-close.                                                                                                   |
| **Customer active=false vẫn pair được**                       | Med      | Pair query `WHERE ... AND active=true`.                                                                                                              |
| **No FAQ content tồn tại**                                    | Med      | Block `getFaq` tới khi admin cung cấp nội dung thật; hoặc drop MVP (KISS).                                                                           |

---

## Recommendations (thứ tự ưu tiên, mandatory pre-build)

1. **⛔ ĐO LƯỜNG DEMAND TRƯỚC** (Devil's Advocate, rẻ nhất): admin log intent+volume DM khách 2 tuần. <15-20 lookup lặp/ngày → **abandon hoặc giữ keyword bot đơn giản**. Đây là điều kiện #1 — mọi design decision phía sau phụ thuộc nó.
2. **Quyết kênh theo demand**: thật → **Zalo OA** (webhook chính thức, 0 ban). Personal chỉ làm experiment dùng một lần. (Kills Critical ban + re-pair migration.)
3. **Sửa pairing**: bỏ phone-only (schema fact broken). Pair theo **order code DH-NNNN** (KH đã có hóa đơn, friction = 0) ± admin PIN. Reject phone="". Giải luôn #12 race.
4. **Fail-close tool gating**: gate trong từng handler + `session.customerId` bound queries + tool allowlist per turn + boundary test CI. State persist DB, default unknown→GUEST.
5. **Hybrid LLM/menu**: fast-path deterministic cho top intents (giá/giờ/địa chỉ/cám ơn) → 0 Gemini; LLM chỉ cho đơn/nợ/ambigu. Giải latency + UX + DA "LLM overkill".
6. **Drop ChannelAdapter MVP** (YAGNI) — extract sau nếu OA committed. Note: adapter k giải quyết re-pair migration nên đừng tin nó là "bảo hiểm kênh".
7. **Ops hardening**: PG pool explicit, chunk-send throttle, in-flight LLM cap, cred file 0600 + exclude backup, PII redact logger, health-check + alert + reconnect.

---

## Câu hỏi mở (mới)

1. NoelFoods có nghĩa vụ bảo mật PII VN không? (gửi phone/debt cho Gemini = data-transfer event).
2. Có kênh out-of-band (in hóa đơn in) cho pairing token? → order code DH-NNNN đã có sẵn = tốt nhất.
3. Ai quản allowlist? action duyệt số có audit không?
4. **Demand thực tế bao nhiêu?** (Câu hỏi quyết định GO/abandon).

---

## Status

**DONE_WITH_CONCERNS** — Verdict CAUTION. Design kỹ thuật (tool-calling, worker isolation) sound, nhưng nền tảng 2 giả định (demand + kênh bannable) chưa kiểm chứng + pairing broken. Recommend đo demand 2 tuần trước mọi `/ck:plan`.
