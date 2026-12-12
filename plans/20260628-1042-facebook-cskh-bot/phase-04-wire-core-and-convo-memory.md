# Phase 04 — Wire Core & Conversation Memory

## Context Links

- Overview: [plan.md](../plan.md)
- Design: `plans/reports/brainstormer-260628-1042-facebook-cskh-bot.md` §6 (3-state flow), §9 (convo-memory)
- Phase 02: [phase-02-schema-and-bot-core](phase-02-schema-and-bot-core.md) (core fns)
- Phase 03: [phase-03-webhook-and-fb-adapter](phase-03-webhook-and-fb-adapter.md) (adapter + webhook)
- Zalo design ref: `plans/reports/brainstormer-260627-2348-zalo-customer-care-bot.md` §4.2 (3-state model)
- Standards: `docs/code-standards.md` (audit, error handling)

## Overview

- Priority: P1
- Status: pending
- Effort: 6h
- Mô tả: Convo memory ring buffer per PSID (in-memory, TTL). Wire webhook → adapter → core pipeline (`processMessage`). Rate-limit per PSID. Mask log SĐT. Entry point `src/bot/index.ts`.

## Key Insights

- **Convo memory ephemeral**: in-memory `Map<psid, ChatMsg[]>` ring buffer (max N msg, default 20) + TTL (`FB_CONVO_TTL_MIN`, default 15). KHÔNG persist tin nhắn → story "no data stored" sạch cho App Review (#11.4).
- **[R2-arch BLOCKER fix] `isWithin24h` wire TRƯỚC mỗi `send()`** trong `processMessage`. `isWithin24h` define ở phase-03 (`messenger-api.server.ts`), gọi ở phase-04. Track `lastCustomerMsgAt = msg.receivedAt` (refresh mỗi inbound). Ngoài 24h → KHÔNG gửi (log + skip), KHÔNG persist pairing nếu chưa. Khách pair xong (DB persist) nhưng reply fail im lặng nếu ngoài window → KHÔNG ship scenario này.
- **[R5-sec] PII redact khi state transition PAIRED→GUEST**: pairing revoke/TTL → `clearHistory(key)` redact customer data + SĐT khỏi ring buffer cho PSID đó. Tránh GUEST follow-up thấy history cũ có PII (tool result turn trước khi marker `[NEEDS_PAIRING]`).
- **processMessage** = orchestrator: dedupe (đã ở adapter) → rate-limit → resolveUser → detect pairing intent → LLM turn → chunk reply → send (qua 24h guard).
- **Pairing intent detection**: nếu GUEST nhắn "...của tôi/đơn/nợ..." → bot set PAIRING state + hỏi SĐT. Có thể giao LLM quyết định (system prompt hướng dẫn) hoặc keyword fallback. **[R13-arch]** Tighten keyword tránh false-positive (xem needsPairing section).
- **Rate-limit per PSID**: token-bucket or sliding window, `FB_BOT_RATE_LIMIT` msg/phút (#1.4).
- **[R7-sec] Mask PII ở MỌI sink**: `maskPii` áp dụng cho console.log, errorMiddleware `console.error`, Sentry breadcrumb (nếu có Sentry active — verify repo), LLM request body log. Raw SĐT KHÔNG bao giờ log ở bất kỳ path nào. Tạo wrapper `logBot(level, msg)` ép team dùng thay `console.log` raw.

## Requirements

### Functional

- F1: `bot/convo-memory.ts` — ring buffer per threadId, TTL, LRU evict. **[R5-sec]** Export `clearHistory(key)` để redact PII khi state transition PAIRED→GUEST.
- F2: `bot/index.ts` — `processMessage(msg: InboundMessage)` orchestrator full pipeline.
- F3: Rate-limit per `(channelId, threadId)` — over limit → silent drop hoặc reply "vui lòng chậm lại".
- F4: **[R7-sec]** Mask helper — `maskPii(text)` mask SĐT/email; wrapper `logBot(level, msg)` ép dùng thay `console.log` raw. Apply ở: console.log, errorMiddleware console.error, Sentry beforeSend/breadcrumb (nếu Sentry active), LLM request body log.
- F5: Wire `fbAdapter.onMessage(processMessage)` ở boot (server module init).
- F6: **[R2-arch]** Wire `isWithin24h(lastCustomerMsgAt)` check TRƯỚC mỗi `send()` trong `processMessage`. Ngoài 24h → log + skip reply, KHÔNG persist pairing nếu chưa.

### Non-functional

- Convo memory bounded (cap entries + msg per entry). LLM fail → fallback reply "hệ thống bận" KHÔNG crash (#7.1). File <200 dòng.

## Interfaces

**Consumes:**

- Phase 02: `resolveUser`, `setPairing`, `pairByPhone`, `runLlmTurn`, `getToolsForState`, `dispatchTool`, `chunkText`, system prompt.
- Phase 03: `fbAdapter`, `sendText`, `InboundMessage`.
- `src/bot/config.ts` (`botConfig.rateLimitPerMin`, `convoTtlMin`).

**Produces:**

- `src/bot/convo-memory.ts`:
  ```typescript
  export interface ChatMsg {
    role: "user" | "assistant" | "tool";
    content: string;
    name?: string;
  }
  export function getHistory(key: string): ChatMsg[]; // [] if absent/expired
  export function pushMessage(key: string, msg: ChatMsg): void; // ring buffer cap 20, refresh TTL
  export function clearHistory(key: string): void;
  ```
- `src/bot/rate-limit.ts`:
  ```typescript
  export function checkRateLimit(key: string, limitPerMin: number): boolean; // true=allowed
  ```
- `src/bot/index.ts`:
  ```typescript
  export async function processMessage(msg: InboundMessage): Promise<void>;
  // wiring entry: called by adapter onMessage
  export function initBot(): void; // fbAdapter.onMessage(processMessage); gọi ở server init
  ```

## Architecture

### processMessage pipeline — [R2-arch] 24h guard + [R5-sec] PII redact

```
processMessage(msg):
  key = `${msg.channelId}:${msg.threadId}`
  lastCustomerMsgAt = msg.receivedAt   // [R2-arch] refresh mỗi inbound
  if !checkRateLimit(key, rateLimitPerMin) → return   // #1.4 silent drop hoặc send "chậm lại"

  // attachment non-text
  if msg.text == null → send(threadId, "Chỉ hỗ trợ tin nhắn văn bản ạ.") ; return  // #2.3

  user = resolveUser(msg.channelId, msg.threadId)
  history = getHistory(key)
  pushMessage(key, {role:"user", content: msg.text})

  // [R5-sec] state transition PAIRED→GUEST (revoke/TTL) → clearHistory redact PII
  //   (xảy ra khi pairing bị revoke qua data-deletion hoặc convo TTL expire)
  if user.state === "GUEST" && history has PAIRED tool-result:
    clearHistory(key)   // redact customer data/SĐT khỏi ring buffer

  // PAIRING flow: nếu user.state==="PAIRING" → treat msg.text as phone
  if user.state === "PAIRING":
    result = pairByPhone(msg.channelId, msg.threadId, msg.text)
    if result.ok:
      clearPairing(); user = {state:"PAIRED", customerId: result.customerId}
      reply = "Đã xác nhận! Bạn có thể hỏi đơn/nợ của mình."
    else:
      reply = pairFailureMessage(result.reason)   // not_found/duplicate/inactive/rate_limited
    // [R2-arch] 24h guard TRƯỚC send
    if !isWithin24h(lastCustomerMsgAt):
      logBot("warn", `24h window expired for ${msg.threadId}, skip send`)   // KHÔNG persist pairing nếu chưa
      if !result.ok: clearPairing()   // ngoài window + pair fail → reset, khách gửi lại
      return
    pushMessage(key, {role:"assistant", content: reply})
    for chunk of chunkText(reply): await send(msg.threadId, chunk)
    return

  // LLM turn
  tools = getToolsForState(user.state)
  ctx = { customerId: user.customerId, channelId, threadId, state: user.state }
  try:
    { reply, toolCalls } = await runLlmTurn({ systemPrompt, messages: history, tools })
    // runLlmTurn đã loop tool_calls + dispatchTool(ctx) nội bộ (phase 02)

    // detect pairing intent từ reply (LLM báo cần SĐT) hoặc keyword fallback
    if user.state === "GUEST" && needsPairing(reply, msg.text):   // [R13-arch] tightened
      setPairing(channelId, threadId)

    // [R2-arch] 24h guard TRƯỚC mỗi send
    if reply && isWithin24h(lastCustomerMsgAt):
      pushMessage(key, {role:"assistant", content: reply})
      for chunk of chunkText(reply): await send(msg.threadId, chunk)
    else if reply && !isWithin24h(lastCustomerMsgAt):
      logBot("warn", `24h window expired for ${msg.threadId}, skip reply`)
  catch err:
    logBot("error", maskPii(String(err)))   // [R7-sec] mask mọi sink
    fallback = "Em xin lỗi, hệ thống đang bận. Vui lòng nhắn lại sau ạ."  // #7.1
    if isWithin24h(lastCustomerMsgAt): await send(msg.threadId, fallback)
```

### initBot wiring

```typescript
// src/bot/index.ts
export function initBot() {
  if (!botConfig.fbEnabled) return;
  fbAdapter.onMessage(processMessage);
  fbAdapter.start(); // noop for FB
}
```

Gọi `initBot()` từ **`src/start.ts`** trong `createStart(() => ({ ... }))` factory body (entry point TanStack Start, đã có `startInstance`). Hoặc side-effect import top-level trong module server-only (loaded khi webhook route import). Chỉ chạy nếu `FB_BOT_ENABLED=true`.

### needsPairing detection — [R13-arch] tighten false-positive

- **Hybrid (preferred)**: LLM marker `[NEEDS_PAIRING]` trong reply (system prompt hướng dẫn "nếu khách hỏi đơn/nợ cá nhân mà chưa PAIRED → trả reply có marker"). Strip marker trước send. Chỉ trigger `setPairing` nếu CẢ marker + keyword match (double-gate).
- **Keyword fallback tightened** (tránh "đơn giá", "nợ gì", "của tôi ở đâu"): yêu cầu context sở hữu:
  - `/\b(đơn hàng|đơn của (tôi|tui|mình|em)|đơn ано|nợ (của (tôi|tui|mình))?(bao nhiêu|bnhiêu|còn))\b/i`
  - KHÔNG match `đơn giá`, `đơn vị`, `nợ gì`, `của tôi ở đâu`.
  - Nếu probe phase-01 PASS → ưu tiên LLM intent decision thay regex (LLM hiểu context tốt hơn).
- Test phase-05: 20 câu khách thật (10 pairing intent + 10 false-positive) calibrate regex/marker.

## Related Code Files

### Modify

- (không existing — wiring mới)

### Create

- `src/bot/convo-memory.ts` — ring buffer + TTL + LRU.
- `src/bot/rate-limit.ts` — sliding window per key.
- `src/bot/log-mask.ts` — `maskPii` (SĐT → `0901***678`, email → `a***@x.com`).
- `src/bot/index.ts` — `processMessage` + `initBot`.

### Delete

- (không)

## Implementation Steps

1. **convo-memory.ts**: `Map<string, {msgs: ChatMsg[], expiresAt}>`. `getHistory`: lazy expire check. `pushMessage`: push + cap 20 (shift oldest) + refresh TTL. Global cap 1000 keys LRU evict oldest access (#4.5). Export `clearHistory(key)` (R5-sec redact).
2. **rate-limit.ts**: `Map<string, number[]>` (timestamps within last 60s). `checkRateLimit`: filter old, push now, return `length <= limit`. Sliding window. Cap map size.
3. **log-mask.ts**: **[R7-sec]** `maskPii(str)`: regex SĐT VN `\b0\d{9,10}\b` → `0xxx***xxx`; email → mask local part. Export `hashPsid(psid)` cho audit. **Export `logBot(level, msg)`** wrapper luôn mask — ép team dùng thay `console.log` raw.
4. **index.ts**: implement `processMessage` per Architecture. Dùng fns phase 02. **[R2-arch]** Wire `isWithin24h(lastCustomerMsgAt)` guard TRƯỚC mỗi `send()`. **[R5-sec]** `clearHistory(key)` khi state transition PAIRED→GUEST. `pairFailureMessage(reason)` map reason→VN text (not_found="Không tìm thấy SĐT...", duplicate="SĐT trùng nhiều hồ sơ, liên hệ shop...", inactive="Tài khoản đã khóa", rate_limited="Bạn đã thử quá nhiều lần, vui lòng thử lại sau 15 phút").
5. **needsPairing**: **[R13-arch]** helper hybrid: marker `[NEEDS_PAIRING]` + tightened keyword regex (xem section needsPairing). Nếu probe PASS → ưu tiên LLM intent.
6. **initBot wiring**: tìm server entry point (TanStack Start `src/entry-server` hoặc nitro plugin). Gọi `initBot()` một lần. Nếu không rõ entry → tạo side-effect import trong `src/server/messenger-api.server.ts` (loaded khi webhook route import).
7. **[R7-sec] Mask toàn bộ sink**: thay `console.log/error` raw → `logBot(level, msg)` wrapper trong processMessage + adapter + errorMiddleware (`src/start.ts` Sentry breadcrumb nếu có active Sentry — verify repo). Raw SĐT KHÔNG bao giờ log.
8. `bunx tsc --noEmit` exit 0.

## Todo List

- [ ] `bot/convo-memory.ts` ring buffer + TTL + LRU + **[R5-sec] clearHistory**
- [ ] `bot/rate-limit.ts` sliding window
- [ ] `bot/log-mask.ts` maskPii + hashPsid + **[R7-sec] logBot wrapper**
- [ ] `bot/index.ts` processMessage pipeline + **[R2-arch] 24h guard** + **[R5-sec] PII redact transition**
- [ ] **[R13-arch]** needsPairing tightened (hybrid marker + regex context)
- [ ] `initBot` wiring ở server entry
- [ ] **[R7-sec]** Mask mọi sink (console/errorMiddleware/Sentry nếu có/LLM body log)
- [ ] `bunx tsc --noEmit` exit 0

## Success Criteria

- [ ] Guest nhắn "đơn của tôi" → bot set PAIRING, hỏi SĐT; nhắn SĐT đúng → PAIRED + reply OK.
- [ ] Guest nhắn SĐT đúng nhưng KHÔNG trong context pairing → KHÔNG tra cứu (tool gate, #1.1).
- [ ] **[R13-arch]** Guest nhắn "đơn giá bao nhiêu" / "nợ gì ở đây" → KHÔNG trigger PAIRING (false-positive avoided).
- [ ] Send 100 msg liên tục từ 1 PSID trong 1 phút → sau `rateLimitPerMin` msg bị drop (#1.4).
- [ ] LLM throw → bot reply fallback "hệ thống bận", KHÔNG crash webhook (#7.1).
- [ ] Convo memory: sau `convoTtlMin` không activity → history expire, bot mất context (#5.2).
- [ ] **[R7-sec]** `maskPii("SĐT 0901234567")` → `"SĐT 0901***4567"`; raw SĐT KHÔNG xuất hiện trong log/console/errorMiddleware/Sentry breadcrumb.
- [ ] **[R5-sec]** State transition PAIRED→GUEST (revoke/TTL) → `clearHistory(key)` redact; GUEST follow-up → KHÔNG thấy PII cũ.
- [ ] **[R2-arch]** Khách hỏi đơn (turn 1, 00:00) → bot hỏi SĐT (turn 2) → khách trả SĐT sau 24h+ → bot KHÔNG send reply (log warn "24h window expired"), pairing KHÔNG persist nếu fail.
- [ ] Restart server → in-memory PAIRED state mất nhưng `Customer.facebookPsid` persisted → `resolveUser` vẫn trả PAIRED (#5.1).
- [ ] Attachment (null text) → bot reply "chỉ hỗ trợ văn bản" (#2.3).

## Risk Assessment

| Scenario #   | Risk                                                                                                                        | Sev          | Mitigation                                                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **R2-arch**  | `isWithin24h` define mà KHÔNG wire → Send API reject ngoài window → bot pair xong reply fail im lặng → khách tưởng bot hỏng | **BLOCKER**  | Wire `isWithin24h(lastCustomerMsgAt)` guard TRƯỚC mỗi `send()` trong processMessage. Ngoài window → log + skip, KHÔNG persist pairing nếu chưa |
| **R5-sec**   | State transition PAIRED→GUEST nhưng history còn PII → GUEST follow-up thấy data cũ (tool result turn trước marker)          | High         | `clearHistory(key)` khi revoke/TTL; tool result turn-local KHÔNG persist vào history (chỉ trong turn scratch)                                  |
| **R7-sec**   | Mask SĐT gap: Sentry breadcrumb / errorMiddleware console.error raw / LLM request body log → leak                           | High         | `logBot` wrapper mask mọi sink; Sentry `beforeSend` hook mask; errorMiddleware wrap maskPii                                                    |
| **R13-arch** | needsPairing regex false-positive ("đơn giá", "nợ gì") → trigger pair sai → UX + leak flow                                  | Medium       | Hybrid marker+regex tightened; ưu tiên LLM intent nếu probe PASS; test 20 câu thật                                                             |
| #1.1         | Guest hỏi "đơn của tôi" → bot lỡ trả data                                                                                   | **Critical** | Tool gate: GUEST không có tool customer; needsPairing detect → set PAIRING trước bất kỳ tool call nào                                          |
| #1.4         | Spammer 100 msg/phút burn token                                                                                             | High         | `checkRateLimit` per PSID; over → silent drop                                                                                                  |
| #7.1         | Withly/LLM router down (timeout/5xx)                                                                                        | High         | try/catch → fallback reply "hệ thống bận"; KHÔNG crash                                                                                         |
| #3.2         | 2 webhook POST cùng PSID đồng thời → race pairing                                                                           | High         | `pairByPhone` đã `$transaction WHERE facebookPsid IS NULL` (phase 02); in-memory PAIRED Map idempotent set                                     |
| #5.1         | Restart giữa pairing (in-memory mất)                                                                                        | Medium       | PSID persisted → resolveUser vẫn PAIRED; chỉ PAIRING-session-mid-flow mất → khách gửi lại SĐT                                                  |
| #5.2         | TTL convo buffer hết giữa hội thoại                                                                                         | Low          | Bot mất context → hỏi lại — acceptable                                                                                                         |
| #4.5         | Ring buffer đầy → LRU evict oldest                                                                                          | Low          | Cap 20 msg + 1000 keys; evict oldest access                                                                                                    |
| #2.1         | Tin nhắn rỗng/emoji                                                                                                         | Low          | `msg.text` rỗng → LLM vẫn xử lý hoặc reply default hướng dẫn                                                                                   |
| #11.2        | SĐT raw leak vào log                                                                                                        | High         | `maskPii` wrap mọi log chứa message content; audit dùng `hashPsid`                                                                             |

## Security Considerations

- **Tool gate vẫn là tuyến chính** (phase 02). Phase 04 chỉ orchestrate — KHÔNG bypass `getToolsForState`.
- `pairByPhone` chỉ gọi khi `user.state === "PAIRING"` (đã qua flow setPairing). KHÔNG pair SĐT nếu guest nhập lẻ tẻ không trong context pairing.
- **[R2-arch]** 24h window guard TRƯỚC mỗi send — tránh reply fail im lặng ngoài window.
- **[R5-sec]** `clearHistory(key)` khi state transition PAIRED→GUEST — redact PII khỏi ring buffer.
- **[R7-sec]** Mask PII ở MỌI sink: `logBot(level, msg)` wrapper thay `console.log` raw; errorMiddleware wrap; Sentry beforeSend (nếu active — verify repo); LLM request body log. Raw SĐT KHÔNG bao giờ log.
- Convo memory KHÔNG persist → restart mất. Đây là feature (no-store story cho App Review #11.4), KHÔNG phải bug.
- Rate-limit silent drop — KHÔNG reply cho spammer (tránh phản tác dụng burn thêm token).
- `initBot` chỉ chạy nếu `FB_BOT_ENABLED=true` — chống webhook active khi chưa setup.

## Next Steps

- Phase 05: E2E test Developer mode (admin/dev tester) + cover tất cả Critical/High scenario + so khớp số liệu bot vs CRM UI.
