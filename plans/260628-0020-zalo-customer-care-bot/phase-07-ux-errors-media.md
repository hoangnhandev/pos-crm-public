# Phase 07 — UX layer (fast-path, media ack, chunking, error states, typing, dedup)

## Context Links

- Scenario: `scenario-260627-2352` #7 (media), #11 (double-tap), #13 (timeout), #28 (DB down), #29 (Gemini down), #34 (session expire)
- Predict recs #5 (hybrid menu), #8 (media ack), #9 (error states), #10 (typing/interim)
- Phase 04: dispatcher, fast-path stub; Phase 06: `GatingError`, rate-limit reasons

## Overview

- **Priority**: P1
- **Status**: pending
- **Effort**: 4h
  User-facing polish. Hybrid menu/LLM (deterministic fast-path for trivial intents). Media acknowledgment (never silent). Typing indicator + interim "đang kiểm tra..." at 1.5s. Warm VN error mapper for DB down / Gemini timeout / expired session / rate-limit / offlist. Chunk send already in phase 02; this phase wires UX around it.

## Key Insights

- Fast-path router started in phase 04 — this phase expands deterministic replies (giá quick-lookup via direct tool call skipping Gemini, giờ giao static, địa chỉ static, cám ơn, menu).
- Media ~30%+ of Zalo VN inbound — silent ignore = lost customer (scenario #7). Acknowledge: photo → "em chỉ đọc được chữ, anh/chị mô tả giúp"; voice → "em chưa nghe được ghi âm, anh/chị gõ chữ nhé"; file → similar.
- Interim msg at 1.5s hides Gemini 2-8s latency (predict rec #9).
- Typing indicator via `api.sendTypingEvent(threadId, type, destType)` (researcher §6).
- Error mapper: catch thrown errors from dispatcher → map to warm VN string + offer human fallback (hotline). Never leak stack/technical detail (scenario #28/#29).
- Double-tap dedup started phase 04 — confirm + add msgId-based idempotency for send (avoid double reply if Gemini slow).

## Requirements

### Functional

- Expand `fast-path.ts` (phase 04): add direct-price fast-path (product name exact-match → searchProducts direct, no Gemini), static delivery/area/return-policy replies (config-driven content), menu.
- `acknowledgeMedia(msg)`: if `hasMedia` → reply per attachment type (photo/voice/file/sticker).
- `typingIndicator(adapter, threadId)`: start on inbound, stop on send. `sendTypingEvent` interval ~2s while waiting.
- `interimMessage`: if Gemini/tool not done by 1.5s → send "Dạ em đang kiểm tra...", continue.
- `errorMapper(err)`: map GatingError/DB error/Gemini timeout/rate-limit → VN string. Always offer hotline.
- `sendWithDedup`: track last sent msgId per threadId; skip if duplicate.

### Non-functional

- All error paths measured: no user-visible stack/English/technical term.
- Sticker/empty inbound → friendly "Dạ anh/chị cần hỏi gì ạ?" (scenario #5).
- Unicode VN preserved end-to-end (diacritics correct in send).

## Architecture — Inbound UX Flow

```mermaid
flowchart TD
    IN[inbound] --> EMPTY{empty/sticker?}
    EMPTY|yes| PROMPT["Dạ anh/chị cần hỏi gì?"]
    EMPTY|no| MEDIA{hasMedia?}
    MEDIA|yes| ACK[acknowledgeMedia reply]
    MEDIA|no| FAST{fast-path?}
    FAST|yes| REPLY[deterministic reply]
    FAST|no| TYPING[typing indicator on]
    TYPING --> GEN{Gemini/tool done <1.5s?}
    GEN|no| INTERIM[send "đang kiểm tra..."]
    INTERIM --> WAIT[continue wait]
    GEN|yes| OUT[reply]
    WAIT --> OUT
    OUT --> OFF{error thrown?}
    OFF|yes| MAP[errorMapper → warm VN + hotline]
    OFF|no| SEND[sendWithDedup chunked]
    MAP --> SEND
```

## Related Code Files

**Create:**

- `src/zalo-bot/messaging/acknowledge-media.ts` — detect attachment type → reply.
- `src/zalo-bot/messaging/typing-indicator.ts` — wrap `api.sendTypingEvent` interval.
- `src/zalo-bot/messaging/interim.ts` — 1.5s timer → send interim.
- `src/zalo-bot/messaging/error-mapper.ts` — `mapErrorToVN(err): string`.
- `src/zalo-bot/messaging/send-safe.ts` — `sendWithDedup(adapter, threadId, msgId, text)` dedup wrapper around sendChunked (phase 02 OA client).
- `src/zalo-bot/config/static-content.ts` — delivery hours, area, return policy, hotline (admin-editable constants).

**Modify:**

- `src/zalo-bot/llm/fast-path.ts` — add direct-price + static-content matchers.
- `src/zalo-bot/llm/dispatcher.ts` — integrate typing/interim/acknowledge/error-mapper/send-safe.

## Implementation Steps

1. `config/static-content.ts`: `DELIVERY_HOURS`, `SERVICE_AREAS`, `RETURN_POLICY`, `HOTLINE`, `HELP_MENU` constants (VN).
2. `messaging/acknowledge-media.ts`: switch on `attachmentTypes` (photo/voice/file) → canned VN reply offering text alternative.
3. `messaging/typing-indicator.ts`: `startTyping(adapter, threadId)` returns stop fn; interval 2s call `sendTypingEvent`.
4. `messaging/interim.ts`: `withInterim(promise, adapter, threadId)` — race promise vs 1.5s timer; if timer wins send interim, await promise.
5. `messaging/error-mapper.ts`:
   - `GatingError(PAIRING_REQUIRED)` → "Dạ tính năng này cần liên kết tài khoản. Anh/chị gửi mã đơn DH-... để em xác minh ạ."
   - `GatingError(RATE_LIMITED)` → "Dạ em đang xử lý nhiều câu hỏi. Anh/chị đợi 1 chút nhé."
   - DB error (Prisma) → "Dạ hệ thống đang bận. Anh/chị thử lại sau hoặc gọi hotline {HOTLINE}."
   - Gemini timeout/quota → "Dạ em đang trả lời chậm. Anh/chị thử lại hoặc gọi {HOTLINE}."
   - session expired → re-pair prompt.
   - unknown → "Dạ em chưa hiểu. Anh/chị gọi {HOTLINE} để được hỗ trợ ạ."
6. `messaging/send-safe.ts`: `Map<threadId, lastMsgId>`; skip if same msgId within 2s; else sendChunked (phase 02 OA client).
7. `fast-path.ts` additions: exact product-name match → direct searchProducts call (no Gemini); "giờ giao"→DELIVERY_HOURS; "khu vực"→SERVICE_AREAS; "đổi trả"→RETURN_POLICY.
8. `dispatcher.ts` integration order: empty→prompt; media→ack; fast-path→reply; else typing+interim+gemini; error→map+send; all via send-safe.
9. Integration test: simulate DB-down (mock prisma throw) → user gets warm msg, no stack.

## Todo Checklist

- [ ] sticker/empty → friendly prompt
- [ ] photo/voice/file inbound → ack reply (not silent)
- [ ] exact product name → direct tool, 0 Gemini
- [ ] static intents (giờ giao/khu vực/đổi trả) → config reply
- [ ] Gemini >1.5s → interim msg sent exactly once
- [ ] typing indicator cycles while waiting
- [ ] DB error → warm VN + hotline, 0 stack leak
- [ ] Gemini timeout → warm VN + hotline
- [ ] sendWithDedup: duplicate msgId → 1 send
- [ ] VN diacritics correct in outbound (visual check)

## Success Criteria

- Photo inbound → reply within 500ms, never silent.
- Forced DB error mid-tool → user sees VN msg + hotline, logs show stack (not user).
- Interim msg appears iff Gemini >1.5s (timing test).
- Repeated identical inbound msgId → exactly 1 outbound.

## Risk Assessment

| Risk                                       | L×I      | Mitigation                                                                                |
| ------------------------------------------ | -------- | ----------------------------------------------------------------------------------------- |
| Stack trace leaks to user                  | Med×High | error-mapper is single chokepoint; tests assert no `/at /` or `Error:` in mapped strings. |
| Interim spam (sent multiple times)         | Low×Med  | Single-shot timer per inbound; send-safe dedup.                                           |
| Typing indicator ban risk                  | Low×Med  | Conservative 2s interval; stop on send.                                                   |
| Static content stale (admin changes hours) | Low×Low  | Config constants, easy edit + redeploy.                                                   |

## Security Considerations

- Error mapper NEVER echoes user input back (reflection vector) — only canned strings + hotline.
- Acknowledge-media does NOT attempt to process/OCR voice/photo in MVP (avoids extra attack surface + cost); text alt offered.

## Next Steps

- → Phase 08 deploy (Procfile worker, PG pool, health, alerts, backup exclusion, E2E).

## Interfaces

**Consumes:** `sendChunked (phase 02 OA client)`, `sendChunked (phase 02 OA client)TypingEvent` (phase 02 may need to expose), `GatingError`, static-content.
**Produces:**

- `export function acknowledgeMedia(msg: NormalizedInbound): string | null`
- `export function mapErrorToVN(err: unknown): string`
- `export async function sendWithDedup(adapter, threadId, msgId, text): Promise<void>`
- `export function startTyping(adapter, threadId): () => void`
- `export async function withInterim<T>(p: Promise<T>, sendInterim: ()=>Promise<void>): Promise<T>`
