# Phase 02 — OA webhook (nitro route, HMAC, dedup, BotInbox enqueue) + OA client

## Context Links

- Report: `plans/reports/researcher-260628-0100-zalo-oa-api-research.md` (HMAC, sendMessage, token 25h, media 2-step, Germany-host-OK, registration blockers — ground truth)
- Plan: `plan.md` (Global Constraints: 2-process model, webhook in web CRM nitro)
- Phase 01: `config.ts`, `worker.ts`, `BotInbox` schema, Procfile `worker:`
- Red-team F1-ops: worker entry/bundle specified here (consumer side).

## Overview

- **Priority**: P1
- **Status**: pending
- **Effort**: 6h
  Implement **OA webhook receiver** (public nitro route in web CRM): HMAC verify `X-ZEvent-Signature`, dedup by `msg_id` (BotInbox unique), respond 200 immediately, enqueue `BotInbox`. Implement **OA client** (sendMessage, token refresh 25h, media 2-step upload→`attachment_id`). Wire **worker** to consume `BotInbox` (poll loop) → placeholder echo. After this phase: user DMs bot → webhook enqueues → worker echoes reply via OA. **Replaces ALL zca-js** (no loginQR/cred/watchdog/35s-reconnect/throttle/VN-proxy).

## Key Insights (from researcher-260628-0100)

- **Webhook = stateless HTTPS POST**, public URL, domain DNS-verified. **NO VN IP requirement** (Germany host OK). **NO persistent socket** (kills ban risk, watchdog, reconnect logic).
- HMAC: `X-ZEvent-Signature` header = `mac = sha256(appId + data + timeStamp + OAsecretKey)`. Verify with `crypto.timingSafeEqual`. `data` = raw JSON string of payload.
- Dedup: webhook may retry; `msg_id` unique on `BotInbox` — insert P2002 = already queued, return 200.
- **Respond 200 within seconds** — Zalo expects fast ack. All Gemini/DB work happens in worker (async). Webhook handler = verify + insert + 200.
- OA user identity = `sender.id` (stable per follower) → `oaUserId`.
- Token: `access_token` header, lifetime 25h, refresh via refresh_token. Store in env/secrets (not cred file).
- sendMessage: `POST https://openapi.zalo.me/v2.0/oa/message`, body `{recipient:{user_id}, message:{text}}`. Chunk ≤800 (mobile-safe) before send.
- Media: 2-step — `POST /oa/upload/image` (FormData) → `attachment_id` → send message with attachment template.
- Followers-only outbound: OA can only message followers. Non-follower DM → enqueue + log, send may 4xx → error mapper (phase 07).
- **No official Node SDK** — hand-roll with `fetch` (researcher rec).

## Architecture — 2-process webhook→queue→worker flow

```mermaid
flowchart LR
    ZALO[Zalo OA servers] -->|HTTPS POST payload + X-ZEvent-Signature| WEB[nitro route POST /webhook/zalo]
    WEB --> HMAC{timingSafeEqual HMAC?}
    HMAC|invalid| REJ[401 + log]
    HMAC|valid| DEDUP{insert BotInbox P2002?}
    DEDUP|dup msg_id| ACK2[200 already-queued]
    DEDUP|new| ACK[200 OK immediate]
    ACK --> INBOX[(BotInbox PENDING)]
    INBOX -->|poll loop| WORKER[worker.ts — always-on]
    WORKER --> GEM[Gemini — phase 04]
    WORKER --> SEND[zalo-oa-client.sendMessage]
    SEND --> ZALO
    WORKER -->|mark DONE/FAILED| INBOX
```

## Related Code Files

**Create:**

- `src/routes/api.zalo-webhook.ts` — TanStack Start nitro route (public, no auth middleware). POST handler: verify HMAC → dedup insert → 200. <120 lines.
- `src/zalo-bot/webhook/verify-hmac.ts` — `verifyZaloSignature(appId, rawBody, timestamp, header, secret): boolean` (timingSafeEqual).
- `src/zalo-bot/webhook/parse-event.ts` — `parseOaEvent(payload): NormalizedInbound | null` (extract event_name, sender.id, message.msg_id, text, attachment; null if not message event).
- `src/zalo-bot/oa-client/zalo-oa-client.ts` — `ZaloOaClient` class: `sendMessage(oaUserId, text)`, `uploadImage(buffer): attachment_id`, `sendImage(oaUserId, attachment_id)`, `refreshToken()`. <200 lines.
- `src/zalo-bot/oa-client/token-manager.ts` — token load + 25h refresh + in-memory cache + refresh-on-401.
- `src/zalo-bot/messaging/chunk.ts` — pure `chunkText(text, maxLen): string[]` (sentence/break boundaries, ≤800).
- `src/zalo-bot/worker/inbox-consumer.ts` — poll loop: `prisma.botInbox.findMany({where:{status:PENDING}, orderBy receivedAt, take N, skipLocked})` → process → mark DONE/FAILED.
- `src/zalo-bot/oa-client/send-safe.ts` — `sendChunked(client, oaUserId, text)` (chunk → loop send → inter-chunk delay).

**Modify:**

- `src/zalo-bot/bootstrap.ts` — instantiate `ZaloOaClient` + `tokenManager`; start `inboxConsumer` poll loop; wire placeholder echo handler; SIGTERM graceful stop.

## Implementation Steps

1. `webhook/verify-hmac.ts`: `const computed = sha256(appId + rawBodyString + timestamp + oaSecret).hex()`; `timingSafeEqual(Buffer.from(headerValue), Buffer.from('mac = '+computed))`. Reject if timestamp skew >5min (replay defense).
2. `webhook/parse-event.ts`: switch on `event_name`: `user_send_message` → `{oaUserId: sender.id, msgId: message.msg_id, text: message.text ?? '', hasMedia: !!message.attachment, attachmentTypes: deriveFromAttachment}`. Other events (`follow`, `unfollow`, `user_send_image`?) → log + null (MVP text-only).
3. `oa-client/token-manager.ts`: load token from `ZALO_OA_ACCESS_TOKEN`; track `expiresAt` (issue+25h); on 401 from OA API → `refreshToken()` (POST token endpoint) → cache new → retry once. If refresh fails → throw → phase-07 error mapper + phase-08 alert.
4. `oa-client/zalo-oa-client.ts`:
   ```
   async sendMessage(oaUserId, text) {
     const token = await tokenManager.get();
     const res = await fetch('https://openapi.zalo.me/v2.0/oa/message', {method:'POST', headers:{'Content-Type':'application/json', access_token: token}, body: JSON.stringify({recipient:{user_id: oaUserId}, message:{text}})});
     if (res.status===401) { await tokenManager.refreshToken(); return this.sendMessage(oaUserId, text); } // retry once
     return res.json();
   }
   ```
   `uploadImage(buffer)`: FormData POST `/oa/upload/image` → `{attachment_id}`. `sendImage(oaUserId, attachment_id)`: message template per researcher §3.
5. `messaging/chunk.ts`: pure fn — split on `\n`/`.`/space, never exceed maxLen.
6. `routes/api.zalo-webhook.ts` (TanStack Start server route):
   ```
   export const POST = async ({request}) => {
     const raw = await request.text(); // raw body for HMAC
     const sig = request.headers.get('X-ZEvent-Signature');
     const ts = ...; payload = JSON.parse(raw);
     if (!verifyZaloSignature(cfg.oaAppId, raw, ts, sig, cfg.oaSecretKey)) return new Response(null,{status:401});
     const evt = parseOaEvent(payload);
     if (!evt) return new Response('ok',{status:200});
     try { await prisma.botInbox.create({data:{oaUserId:evt.oaUserId, msgId:evt.msgId, payload: raw as any, status:'PENDING'}}); }
     catch (e) { if (isP2002(e)) return new Response('ok',{status:200}); throw e; } // dedup
     return new Response('ok',{status:200});
   };
   ```
   **CRITICAL: NO auth middleware on this route.** Verify route is outside CRM auth-protected routes (place at `/webhook/zalo` or `/api/zalo-webhook` — confirm nitro routing convention). HMAC is the only auth.
7. `worker/inbox-consumer.ts`:
   ```
   async function poll() {
     const batch = await prisma.botInbox.findMany({where:{status:'PENDING'}, orderBy:{receivedAt:'asc'}, take: CONCURRENCY, skipLocked});
     await Promise.all(batch.map(handleInboxRow)); // CONCURRENCY ≤ pool headroom
     setTimeout(poll, POLL_INTERVAL_MS); // e.g. 500ms
   }
   async function handleInboxRow(row) { try { await HANDLER(row); await markDone(row.id); } catch(e) { await markFailed(row.id, e.message); } }
   ```
8. `bootstrap.ts`: `tokenManager` init → `inboxConsumer.start(poll)` → register placeholder `HANDLER` = parse payload → `sendChunked(client, oaUserId, 'echo: '+text)`. Wire SIGTERM → stop poll → exit.
9. Smoke test: (a) unit `verifyZaloSignature` (known appId/secret/payload → expected mac). (b) `curl -X POST` webhook with valid HMAC + sample payload → 200 + BotInbox row created. (c) worker running → echoes reply via OA (admin follows test OA, DMs "ping" → bot echoes).

## Todo Checklist

- [ ] HMAC verify unit test (timingSafeEqual, replay skew>5min rejected)
- [ ] webhook route returns 200 on valid sig, 401 on invalid
- [ ] dedup: same msg_id POST twice → 1 BotInbox row, both 200
- [ ] webhook route has NO CRM auth middleware (confirm)
- [ ] OA client sendMessage returns OA success JSON
- [ ] tokenManager refresh on 401 (mock OA returning 401 then 200)
- [ ] chunk ≤800 (unit test, 2000-char input → 3 chunks)
- [ ] inboxConsumer poll loop processes PENDING → DONE
- [ ] worker SIGTERM → clean stop
- [ ] echo smoke: DM "ping" → bot echoes via OA

## Success Criteria

- Valid webhook POST → 200 < 500ms (no Gemini/DB-heavy work in handler).
- Replay (same payload, old timestamp >5min) → 401.
- Duplicate msg_id → exactly 1 BotInbox row, 0 duplicate replies.
- Worker consumes queue: PENDING→DONE in <2s (echo path).
- No zca-js import anywhere (grep `zca-js` → 0 hits in src/).
- No cred-file/watchdog/VN-proxy code.

## Risk Assessment

| Risk                                                      | L×I          | Mitigation                                                                              |
| --------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------- |
| HMAC verify wrong (signature format / appId concat order) | Med×Critical | Unit test with sample from researcher §1; cross-check with Zalo OA dashboard test-send. |
| Webhook behind CRM auth middleware (403)                  | Med×High     | Confirm route placement; route returns 200 unauthenticated.                             |
| Token expiry mid-send → user sees error                   | Med×Med      | tokenManager 401-refresh-and-retry-once.                                                |
| BotInbox poll storm (empty queue → tight loop)            | Low×Med      | POLL_INTERVAL 500ms floor; skipLocked prevents dup processing.                          |
| Non-follower DM → sendMessage 4xx                         | Med×Low      | Catch → log BotMessageLog.errorFlag; phase-07 ack "vui lòng quan tâm OA".               |
| Payload parse edge (image event shape undocumented)       | Med×Med      | parseOaEvent returns null on unknown → log + 200 (never 500).                           |

## Security Considerations

- **HMAC is the ONLY webhook auth** — verify on EVERY request, timingSafeEqual, replay-skew window 5min.
- Raw payload stored in `BotInbox.payload` (for replay/debug) — phase-06 redact applies to BotMessageLog; BotInbox payload purged on retention (phase-08).
- OA tokens (`ZALO_OA_ACCESS_TOKEN` etc.) = secret; env-only, never logged. Phase-08 sets 0600 + backup-exclude on secret store. (No cred-file crown jewel like zca-js — tokens are refreshable, rotatable.)
- Webhook route must NOT have CRM session auth (OA can't authenticate). Ensure not caught by global auth middleware.
- Worker `CONCURRENCY ≤ pool connection_limit − headroom` (S7) — phase-08 sizes.

## Next Steps

- → Phase 03 builds session FSM (consuming `oaUserId` from BotInbox payload).
- → Phase 04 dispatcher replaces placeholder echo HANDLER.
- → Phase 07 wires media ack / error mapper around OA client 4xx.

## Interfaces

**Consumes:** `BotConfig` (oaAppId, oaSecretKey, oaAccessToken, oaRefreshToken), `prisma.botInbox`, nitro server route API.
**Produces:**

- `export interface NormalizedInbound { oaUserId: string; msgId: string; text: string; hasMedia: boolean; attachmentTypes?: string[]; ts: number; }`
- `export function verifyZaloSignature(appId: string, rawBody: string, timestamp: string, header: string, secret: string): boolean`
- `export function parseOaEvent(payload: unknown): NormalizedInbound | null`
- `export class ZaloOaClient { sendMessage(oaUserId: string, text: string): Promise<unknown>; uploadImage(buffer: Buffer): Promise<string>; sendImage(oaUserId: string, attachmentId: string): Promise<unknown>; }`
- `export class TokenManager { get(): Promise<string>; refreshToken(): Promise<void>; }`
- `export function chunkText(text: string, maxLen: number): string[]`
- `export async function sendChunked(client: ZaloOaClient, oaUserId: string, text: string): Promise<void>`
- `export function startInboxConsumer(handler: (row: BotInboxRow) => Promise<void>): { stop(): void }`
- Webhook: `POST /api/zalo-webhook` (or `/webhook/zalo`) — public nitro route, 200 on success/dedup, 401 on bad HMAC.
