# Phase 03 — Webhook Server Route & FB Messenger Adapter

## Context Links

- Overview: [plan.md](../plan.md)
- Design: `plans/reports/brainstormer-260628-1042-facebook-cskh-bot.md` §5 (architecture FB)
- Webhook research: `plans/reports/researcher-260628-1016-facebook-messenger-webhook-tanstack-start.md` §1.2 (cú pháp), §3.1 (fire-and-forget), §4.1 (GET verify), §5 (Dokku)
- FB platform: `plans/reports/researcher-260628-1016-facebook-messenger-bot.md` §4 (Send API), §5 (payload PSID), §6 (rate limit)
- Standards: `docs/code-standards.md` (Server Route KHÔNG server fn)

## Overview

- Priority: P1
- Status: pending
- Effort: 8h
- Mô tả: TanStack Start Server Route `/webhook/facebook-messenger` (GET verify + POST HMAC verify + fire-and-forget + dedupe `mid`). Send API wrapper `messenger-api.server.ts`. FB adapter impl `ChannelAdapter`.

## Key Insights

- **Server Route** = `createFileRoute(path)({ server: { handlers: { GET, POST } } })` — KHÔNG `createServerFn`. Public, HMAC verify thay auth user.
- **[R2-sec / R7-arch] HMAC verify trên RAW BODY byte-exact** — `await request.text()` (hoặc `arrayBuffer()`) TRƯỚC `JSON.parse`. Risk: Nitro middleware có thể auto-consume body stream → `request.text()` trả "" hoặc throw "body already consumed". Đây là **first Server Route** trong codebase (0 reference-proof). Smoke test `openssl dgst -sha256 -hmac "$APP_SECRET"` trên raw body phải khớp chữ ký handler tính. Nếu Nitro consumed → config `nitro.routeRules` skip body-parse cho `/webhook/**` hoặc dùng `readRawBody(event)` (h3).
- **HMAC SHA256 verify BẮT BUỘC** mỗi POST (`X-Hub-Signature-256` + `FB_APP_SECRET`) — skip = bot bị inject data fake (#8.3).
- **[R4-sec / H2]** `verifyFbSignature` reject `!appSecret || !sigHeader` trước compare (defence-in-depth vs boot assert phase-01). KHÔNG có path `NODE_ENV !== production` skip.
- **Fire-and-forget**: POST ack 200 NGAY (<3s), process async `.catch()`. Restart giữa process = mất msg (acceptable #3.5).
- **Dedupe `mid`** TTL 5p chống FB resend (#3.1). Replay attack cũng chặn qua mid trùng (#8.2).
- **GET verify**: `hub.mode=subscribe` + `hub.verify_token` constant-time compare → return `hub.challenge` plain text.
- **[R9-sec] Send API token ưu tiên Authorization header** `Bearer ${PAGE_TOKEN}` thay query string (FB Graph API hỗ trợ). Nếu FB chỉ chấp nhận query → disable nginx access log URI hoặc redact query (log redact wrapper).
- Send API `POST /v23.0/me/messages` (Authorization header). Chunk >2000 char.
- 24h window: reply trong 24h sau tương tác cuối khách (#3.4). Send API reject ngoài window → log + bỏ qua. **[R2-arch]** `isWithin24h` check được wire trong `processMessage` phase-04 TRƯỚC mỗi `send()`.

## Requirements

### Functional

- F1: GET handler verify `hub.*` → return challenge plain text 200 (hoặc 403).
- F2: POST handler verify HMAC `X-Hub-Signature-256` → 401 nếu sai (KHÔNG 200 fake).
- F3: POST ack 200 fire-and-forget `processMessage().catch()`.
- F4: Dedupe `mid` in-memory TTL 5p (bounded LRU, #4.4).
- F5: `messenger-api.server.ts` — Send API `sendText(psid, text)` + signature verify helper + chunk.
- F6: `channels/facebook-messenger.adapter.ts` — impl `ChannelAdapter` (onMessage register handler, send→Send API chunked, start noop).

### Non-functional

- File <200 dòng. HMAC verify constant-time. Raw body đọc TRƯỚC json parse (signature tính trên raw string). ACK <3s.

## Interfaces

**Consumes:**

- `src/bot/channel-adapter.ts` (`ChannelAdapter`, `InboundMessage`) — phase 01.
- `src/bot/config.ts` (`botConfig.fb*`) — phase 01.
- TanStack Start `createFileRoute` from `@tanstack/react-router`.

**Produces:**

- `src/routes/webhook/facebook-messenger.ts` — Server Route default export `Route`.
- `src/server/messenger-api.server.ts`:
  ```typescript
  export function verifyFbSignature(rawBody: string, signatureHeader: string): boolean;
  export async function sendText(psid: string, text: string): Promise<void>; // chunk internal
  export function isWithin24h(lastReceivedAt: Date): boolean;
  ```
- `src/channels/facebook-messenger.adapter.ts`:
  ```typescript
  export class FacebookMessengerAdapter implements ChannelAdapter {
    private handler?: (msg: InboundMessage) => Promise<void>;
    onMessage(handler): void {
      this.handler = handler;
    }
    async send(threadId: string, text: string): Promise<void>; // chunkText + sendText
    async start(): Promise<void>; // noop (webhook-driven, không socket)
    // entry point gọi TỪ webhook route: handleWebhookPayload(payload)
    async handleWebhookPayload(payload: FbWebhookPayload): Promise<void>;
  }
  export const fbAdapter = new FacebookMessengerAdapter();
  ```

## Architecture

### GET verify flow

```
GET /webhook/facebook-messenger?hub.mode=subscribe&hub.verify_token=X&hub.challenge=Y
  → mode==="subscribe" && timingSafeEqual(token, FB_VERIFY_TOKEN)
    ? Response(challenge, 200, text/plain)
    : Response(403)
```

### POST flow — [R2-sec] raw body byte-exact, single-read

```
POST /webhook/facebook-messenger
  rawBody = await request.text()                              // [R2-sec] đọc 1 LẦN, cache cho handler (Nitro auto-consume risk)
  sig = request.headers.get("x-hub-signature-256")
  if !verifyFbSignature(rawBody, sig) → Response(401)         // #8.3 + [R4-sec] reject empty secret/header
  payload = JSON.parse(rawBody)                               // parse SAU verify (chống JSON-deserialize attack trên body chưa auth)
  fbAdapter.handleWebhookPayload(payload).catch(logErr)       // fire-and-forget
  return Response.json({received:true}, 200)                  // ack ngay
// Verify Implementation Step 5: nếu rawBody === "" trong handler → Nitro consumed →
//   config nitro.routeRules '/webhook/**' { bodyFormat: 'string' } hoặc readRawBody(event)
```

### handleWebhookPayload (adapter)

```
for entry of payload.entry:
  for event of entry.messaging:
    if !event.message || !event.sender?.id → skip
    if dedupe.has(event.message.mid) → skip                   // #3.1
    dedupe.set(event.message.mid, TTL 5p)
    msg = InboundMessage {
      channelId: "facebook",
      threadId: event.sender.id,           // PSID
      text: event.message.text ?? null,    // null = attachment #2.3
      messageId: event.message.mid,
      receivedAt: new Date(event.timestamp),
    }
    await this.handler?.(msg)              // core (phase 04 wire)
```

### Send flow — [R9-sec] token via Authorization header

```
sendText(psid, text):
  chunks = chunkText(text, 2000)
  for c of chunks:
    res = fetch(`${GRAPH}/v23.0/me/messages`, {
      method: POST,
      headers: { Authorization: `Bearer ${PAGE_TOKEN}`, "Content-Type": "application/json" },   // [R9-sec] KHÔNG query string
      body: JSON.stringify({ recipient: { id: psid }, message: { text: c } })
    })
    if res.status === 401 → log "PAGE TOKEN expired" + alert  // #8.4 (log redact, KHÔNG echo URL/header)
    if res.status === 429 → log rate-limit
    if !ok → log + break (KHÔNG retry vô hạn #7.3)
// Fallback: nếu FB reject Bearer (chỉ chấp nhận query ?access_token=) →
//   dùng query string NHƯNG config nginx `access-log-format` ẩn query hoặc disable access log outbound.
//   Test thực tế trước chốt.
```

## Related Code Files

### Modify

- (không file existing — toàn bộ tạo mới)

### Create

- `src/routes/webhook/facebook-messenger.ts` — Server Route GET+POST.
- `src/server/messenger-api.server.ts` — verifyFbSignature + sendText + isWithin24h.
- `src/channels/facebook-messenger.adapter.ts` — `FacebookMessengerAdapter`.
- `src/server/fb-dedupe.server.ts` — in-memory Map mid → expiresAt, LRU bounded (cap 10k, #4.4).

### Delete

- (không)

## Implementation Steps

1. **messenger-api.server.ts**:
   - `verifyFbSignature(rawBody, sigHeader)`: **[R4-sec]** reject `!appSecret || !sigHeader` trước compare (KHÔNG rely boot assert). Parse `sha256=...`, `crypto.createHmac("sha256", APP_SECRET).update(rawBody).digest("hex")`, compare `crypto.timingSafeEqual` (constant-time). Return false nếu header thiếu/format sai/length mismatch.
   - `sendText(psid, text)`: per Architecture **[R9-sec] dùng Authorization header**. Dùng `chunkText` từ `bot/messaging/chunk.ts` (phase 02). Log redact (KHÔNG echo token/URL).
   - `isWithin24h(date)`: `Date.now() - date.getTime() < 24*3600*1000`. **[R2-arch]** Sẽ được wire trong `processMessage` (phase-04) TRƯỚC mỗi `send()` — define ở đây, call ở phase-04.
2. **fb-dedupe.server.ts**: `Map<string, number>` (mid → expiresAt ms). `has(mid)`: check + lazy expire. `set(mid, ttlMs=300000)`. Cap 10000 entries, evict oldest khi vượt (LRU) — #4.4.
3. **facebook-messenger.adapter.ts**: implement class per Interfaces. `handleWebhookPayload` parse + dedupe + call handler. Export singleton `fbAdapter`.
4. **webhook route** `src/routes/webhook/facebook-messenger.ts`:

   ```typescript
   import { createFileRoute } from "@tanstack/react-router";
   export const Route = createFileRoute("/webhook/facebook-messenger")({
     server: { handlers: { GET, POST } },
   });
   ```

   - GET: per Architecture.
   - POST: **[R2-sec]** raw body 1 lần (cache biến local) → verifyFbSignature → 401 nếu sai → fire-and-forget `fbAdapter.handleWebhookPayload` → 200.

5. **[R2-sec / R7-arch] Sanity byte-exact local**:
   - `bun run dev` + curl GET verify đúng/sai token → 200/403.
   - Gen raw body JSON + HMAC: `BODY='{"object":"page",...}'; SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$FB_APP_SECRET" | sed 's/^.* //')`.
   - `curl POST -H "X-Hub-Signature-256: sha256=$SIG" -H "Content-Type: application/json" --data-raw "$BODY" /webhook/facebook-messenger` → 200.
   - **Verify handler nhận `rawBody` byte-exact** (log `rawBody.length` so vs `BODY.length`). Nếu `rawBody === ""` → Nitro consumed → fix `nitro.routeRules` hoặc `readRawBody(event)` (h3).
   - curl HMAC sai (thay 1 byte) → 401.
6. `bunx tsc --noEmit` exit 0. `bun run build` OK.

## Todo List

- [ ] `messenger-api.server.ts` verifyFbSignature **[R4-sec] reject empty secret + constant-time**
- [ ] `sendText` **[R9-sec] Authorization header** + chunk + error handling (401/429) + log redact
- [ ] `fb-dedupe.server.ts` Map TTL + LRU cap
- [ ] `channels/facebook-messenger.adapter.ts` impl ChannelAdapter
- [ ] `routes/webhook/facebook-messenger.ts` GET+POST **[R2-sec] raw body 1 lần**
- [ ] **[R2-sec / R7-arch]** curl smoke GET (verify OK + 403) + POST (HMAC OK byte-exact + 401) + assert `rawBody.length`
- [ ] `bunx tsc --noEmit` + `bun run build` exit 0

## Success Criteria

- [ ] GET `?hub.mode=subscribe&hub.verify_token=correct&hub.challenge=X` → 200 body `X` text/plain.
- [ ] GET sai token → 403.
- [ ] **[R2-sec / R7-arch]** POST HMAC đúng (openssl gen trên raw body) → 200 + handler nhận `rawBody` byte-exact (length khớp). Nếu `rawBody===""` → fix Nitro config, KHÔNG proceed.
- [ ] POST HMAC sai/thiếu → 401 (KHÔNG process).
- [ ] **[R4-sec]** `verifyFbSignature(rawBody, sig)` với `appSecret=""` → false (KHÔNG rely boot assert alone).
- [ ] POST cùng `mid` 2 lần → handler chạy 1 lần (dedupe).
- [ ] `sendText(psid, text 5000 char)` → 3 Send API calls (chunk), token truyền qua **Authorization header** (KHÔNG query string).
- [ ] Send API trả 401 → log "token expired" (KHÔNG echo token/URL), KHÔNG throw crash.
- [ ] Build pass, file đều <200 dòng.

## Risk Assessment

| Scenario #           | Risk                                                                                           | Sev          | Mitigation                                                                                                                                    |
| -------------------- | ---------------------------------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **R2-sec / R7-arch** | Nitro auto-consume body stream → `request.text()` trả "" → HMAC mismatch silent 401 → bot chết | **Critical** | Smoke test byte-exact (Implementation Step 5); nếu consumed → `nitro.routeRules '/webhook/**'` skip body-parse hoặc `readRawBody(event)` (h3) |
| **R9-sec**           | Page Access Token trong query string → nginx/CDN access log leak → attacker mạo danh Page      | High         | Authorization header `Bearer`; nếu FB bắt query → disable/redact nginx access log URI                                                         |
| **R4-sec / H2**      | Boot skip HMAC (`NODE_ENV !== production`) hoặc empty `APP_SECRET` → forge signature           | **Critical** | Boot assert phase-01 + `verifyFbSignature` reject empty secret độc lập; KHÔNG env-skip path                                                   |
| #8.3                 | Webhook fake sai HMAC → inject data                                                            | **Critical** | `verifyFbSignature` BẮT BUỘC, constant-time compare, 401 nếu sai. KHÔNG có flag bỏ qua                                                        |
| #7.5                 | ALL webhook 401 (APP_SECRET sai config hoặc encoding drift) → bot chết im                      | **Critical** | Log spike 401 + alert admin; smoke test HMAC byte-exact khi deploy                                                                            |
| #10.5                | Webhook thiếu subscribe field `messages` → không nhận event                                    | **Critical** | Verify subscription trong FB Dashboard sau setup; smoke test send msg thật Phase 05                                                           |
| #8.2                 | Replay attack (bắt webhook cũ replay)                                                          | High         | HMAC OK nhưng `mid` trùng → dedupe chặn                                                                                                       |
| #3.1                 | FB resend duplicate event → double reply                                                       | High         | Dedupe `mid` TTL 5p                                                                                                                           |
| #8.4                 | Page Token expired/revoked → Send API 401                                                      | High         | Log + alert admin; KHÔNG chết im, KHÔNG retry vô hạn                                                                                          |
| #7.3                 | Send API fail (4xx)                                                                            | High         | Log + bỏ qua reply đó; KHÔNG retry loop                                                                                                       |
| #3.3                 | LLM/Withly trả chậm >20s                                                                       | Medium       | Webhook đã ack 200; reply trễ chấp nhận, KHÔNG retry                                                                                          |
| #3.4                 | 24h window hết giữa pairing                                                                    | Medium       | `isWithin24h` wire trong processMessage (phase-04) trước mỗi send                                                                             |
| #4.4                 | Dedupe Set phình memory                                                                        | Medium       | LRU cap 10k entries + TTL lazy expire                                                                                                         |
| #2.3                 | Attachment non-text                                                                            | Medium       | `event.message.text ?? null` → handler Phase 04 reply "chỉ hiểu văn bản"                                                                      |

## Security Considerations

- **[R2-sec] HMAC verify trên raw body byte-exact** = tuyến phòng đầu tiên. Signature tính trên **raw body string** (KHÔNG JSON re-serialized — chữ ký sẽ khác). Verify handler nhận đúng raw bytes (smoke test length).
- **[R4-sec]** `FB_APP_SECRET` boot assert (phase-01) + `verifyFbSignature` reject empty secret độc lập (defence-in-depth).
- `FB_APP_SECRET` secret, KHÔNG log. `FB_VERIFY_TOKEN` compare constant-time (`timingSafeEqual`) chống timing attack.
- Webhook URL public → KHÔNG trust payload structure (validate `entry[].messaging[]` từng level, skip nếu thiếu).
- PSID = opaque ID, KHÔNG PII — safe log. Nhưng SĐT trong message text KHÔNG log raw (mask) — Phase 04 mask log.
- **[R9-sec]** Send API token ưu tiên **Authorization header** `Bearer`. KHÔNG query string. Log redact — KHÔNG echo token/URL khi 401/429.
- Rate-limit Send API per PSID (~200/h FB limit) — thêm guard ở Phase 04.

## Next Steps

- Phase 04: wire `fbAdapter.onMessage(processMessage)` — gọi core (resolveUser → LLM → reply). Convo memory ring buffer. Mask log SĐT. Rate-limit.
