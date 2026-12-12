# Phase 01 — Env & Core Scaffold

## Context Links

- Overview: [plan.md](../plan.md)
- Design: `plans/reports/brainstormer-260628-1042-facebook-cskh-bot.md` §9 (module layout), §10 (deploy topology)
- Webhook research: `plans/reports/researcher-260628-1016-facebook-messenger-webhook-tanstack-start.md` §4.2 (env vars)
- Standards: `docs/code-standards.md` (cấu trúc thư mục, kebab-case, <200 dòng)

## Overview

- Priority: P1
- Status: pending
- Effort: 4h
- Mô tả: Setup env vars FB + scaffold `src/bot/` (core channel-agnostic) + `src/channels/` dir + `.env.example`. KHÔNG implement logic (chỉ interface/types/dir).

## Key Insights

- Core `src/bot/` **channel-agnostic** từ đầu (Zalo sau dùng chung) — KHÔNG import `facebook-*` hay `zalo-*` vào `src/bot/*`.
- Webhook + Send API nằm NGOÀI core (`src/channels/`, `src/routes/`, `src/server/`) — core chỉ thấy `ChannelAdapter` interface.
- `LLM_*` env đã có (Phase 06 marketing) — reuse, KHÔNG thêm mới.
- Webhook = Server Route KHÔNG server fn → không subject default-deny `getCurrentUser()` (dùng HMAC thay).
- **[R1-arch BLOCKER] Withly tool-calling CHƯA verify**: `src/server/llm-service.server.ts` hiện chỉ `/chat/completions` + `response_format: json_object`, KHÔNG reference `tools`/`tool_calls`/`function`. Toàn bộ giá trị bot = tool-calling query CRM real-time. **Probe script PHẢI PASS trước phase-02 code** — nếu Withly router strip `tools` field → fallback manual keyword→tool dispatch (document phase-02).

## Requirements

### Functional

- F0: **[R1-arch BLOCKER] Withly tool-calling probe** — script `scripts/probe-withly-tools.ts` verify `/chat/completions` trả `tool_calls` khi gửi `tools` definition. **Phase-02 BLOCKED cho đến khi probe PASS**.
- F1: 7 env vars FB mới có trong `.env.example` + Dokku config checklist.
- F2: Tạo `src/bot/` tree dir + `channel-adapter.ts` interface (TS type only, no impl).
- F3: Tạo `src/channels/` dir (FB adapter phase 03, Zalo adapter plan khác).
- F4: **[H2/R4-sec] Validate env ở boot fail-fast** — assert `FB_APP_SECRET`, `FB_PAGE_ACCESS_TOKEN`, `FB_VERIFY_TOKEN` non-empty khi `FB_BOT_ENABLED=true` (throw clear error, KHÔNG depend trên `NODE_ENV !== production` skip). defence-in-depth: `verifyFbSignature` (phase-03) + `parseSignedRequest` (phase-06) cũng reject empty `appSecret` độc lập.

### Non-functional

- File <200 dòng. TypeScript `strict: true`. `bunx tsc --noEmit` exit 0.

## Interfaces

**Consumes:**

- `process.env.LLM_BASE_URL`, `LLM_API_KEY`, `LLM_CHAT_MODEL` (đã có Phase 06).
- `docs/code-standards.md` patterns.

**Produces:**

- `src/bot/channel-adapter.ts`:
  ```typescript
  export interface InboundMessage {
    channelId: "facebook" | "zalo"; // đa kênh
    threadId: string; // PSID (FB) hoặc userId (Zalo)
    text: string | null; // null = attachment non-text
    messageId: string; // mid (FB) hoặc msgId (Zalo) — dedupe key
    receivedAt: Date;
  }
  export interface ChannelAdapter {
    onMessage(handler: (msg: InboundMessage) => Promise<void>): void;
    send(threadId: string, text: string): Promise<void>; // chunking internal
    start(): Promise<void>; // FB: noop; Zalo: login socket
  }
  ```
- `src/bot/config.ts` (env loader validated):
  ```typescript
  export const botConfig = {
    fbEnabled: boolean,
    verifyToken,
    appSecret,
    pageAccessToken,
    graphApiVersion: "v23.0",
    rateLimitPerMin: number,
    convoTtlMin: number,
    llmBaseUrl,
    llmApiKey,
    llmChatModel,
  };
  ```

## Architecture

Scaffold-only. Không data flow runtime. Dir tree:

```
src/
├─ bot/
│  ├─ channel-adapter.ts        # interface (this phase)
│  ├─ config.ts                 # env validated (this phase)
│  ├─ state/                    # dir rỗng + .gitkeep (phase 02 fill)
│  ├─ llm/                      # dir rỗng + .gitkeep
│  ├─ tools/                    # dir rỗng + .gitkeep
│  └─ messaging/                # dir rỗng + .gitkeep
└─ channels/                    # dir rỗng + .gitkeep (phase 03 fill FB adapter)
```

## Related Code Files

### Modify

- `.env.example` — append 7 FB env vars.

### Create

- `scripts/probe-withly-tools.ts` — **[R1-arch]** Withly tool-calling capability probe (run-once, chạy đầu phase-01, gate phase-02).
- `src/bot/channel-adapter.ts` — interface + `InboundMessage` type.
- `src/bot/config.ts` — validated env loader (zod hoặc manual guard).
- `src/bot/state/.gitkeep`, `src/bot/llm/.gitkeep`, `src/bot/tools/.gitkeep`, `src/bot/messaging/.gitkeep`
- `src/channels/.gitkeep`

### Delete

- (không)

## Implementation Steps

0. **[R1-arch BLOCKER — chạy ĐẦU TIÊN, trước mọi step]** Withly tool-calling probe `scripts/probe-withly-tools.ts`:
   ```typescript
   // Gửi POST ${LLM_BASE_URL}/chat/completions với:
   //   model: LLM_CHAT_MODEL
   //   messages: [{role:"user", content:"What time is it? Use the get_time tool."}]
   //   tools: [{type:"function", function:{name:"get_time", description:"...", parameters:{type:"object", properties:{}}}}]
   //   tool_choice: "auto"
   // Verify: choices[0].message.tool_calls?.[0]?.function?.name === "get_time"
   //   PASS  → log "Withly supports tool calling" → phase-02 tiếp tục LLM tool-calling path
   //   FAIL  → log "Withly KHÔNG support tools" → phase-02 dùng fallback manual keyword→tool dispatch
   // Chốt kết quả (PASS/FAIL) vào commit message + phase-02 Key Insight.
   ```
   Chạy: `source .env && bun run scripts/probe-withly-tools.ts`. KHÔNG commit secret.
1. Read `.env.example` hiện tại → xác nhận `LLM_*` đã có, KHÔNG duplicate.
2. Append block FB bot vào `.env.example`:
   ```env
   # ===== FACEBOOK MESSENGER BOT =====
   FB_BOT_ENABLED=false                    # toggle on khi deploy
   FB_VERIFY_TOKEN=<random ≥32 chars>      # GET webhook verify
   FB_APP_SECRET=<app secret>              # HMAC SHA256 verify POST
   FB_PAGE_ACCESS_TOKEN=EAA...             # Send API
   FB_GRAPH_API_VERSION=v23.0              # pin exact, KHÔNG bump
   FB_BOT_RATE_LIMIT=10                    # msg/phút per PSID
   FB_CONVO_TTL_MIN=15                     # ring buffer TTL
   FB_PAIRING_RATE_LIMIT=3                 # [R3-sec] pairing attempts per PSID per 15p
   ```
3. Tạo `src/bot/config.ts`: parse + validate env; **[H2/R4-sec]** throw readable error nếu `FB_BOT_ENABLED=true` mà thiếu `FB_APP_SECRET`/`FB_PAGE_ACCESS_TOKEN`/`FB_VERIFY_TOKEN`. Export `botConfig` const.
4. Tạo `src/bot/channel-adapter.ts`: interface `ChannelAdapter` + type `InboundMessage` (signature ở Interfaces).
5. Tạo dir trống + `.gitkeep`: `src/bot/state/`, `src/bot/llm/`, `src/bot/tools/`, `src/bot/messaging/`, `src/channels/`.
6. Chạy `bunx tsc --noEmit` → exit 0.

## Todo List

- [ ] **[R1-arch]** `scripts/probe-withly-tools.ts` PASS (Withly tool_calls返) — hoặc chốt fallback
- [ ] `.env.example` append 7 FB vars + `FB_PAIRING_RATE_LIMIT` (KHÔNG commit `.env` thật)
- [ ] `src/bot/config.ts` validated loader **[H2/R4-sec] boot assert secret non-empty**
- [ ] `src/bot/channel-adapter.ts` interface
- [ ] Scaffold dirs + `.gitkeep`
- [ ] `bunx tsc --noEmit` exit 0
- [ ] Cập nhật `docs/system-architecture.md` thêm node "FB Bot (src/bot/)" nếu cần

## Success Criteria

- [ ] **[R1-arch GATE]** Probe Withly tool-calling: kết quả PASS/FAIL chốt commit message. Nếu FAIL → phase-02 enable manual dispatch path ( KHÔNG assume LLM function-calling).
- [ ] `.env.example` có 7 FB vars + `FB_PAIRING_RATE_LIMIT` + comment giải thích mỗi var.
- [ ] `src/bot/channel-adapter.ts` export `ChannelAdapter` interface + `InboundMessage` type, `bunx tsc --noEmit` pass.
- [ ] **[H2/R4-sec]** `src/bot/config.ts` throw lỗi rõ ràng khi `FB_BOT_ENABLED=true` thiếu `FB_APP_SECRET`/`FB_PAGE_ACCESS_TOKEN`/`FB_VERIFY_TOKEN` (test bằng cách set thiếu env). KHÔNG có path skip theo `NODE_ENV`.
- [ ] Dir tree `src/bot/{state,llm,tools,messaging}/` + `src/channels/` tồn tại.

## Risk Assessment

| #         | Risk                                                                                                         | Sev          | Mitigation                                                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------ | ------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| R1-arch   | Withly router strip `tools` field → LLM KHÔNG bao giờ gọi tool → bot bịa số (vi phạm Critical #7.2 inverted) | **BLOCKER**  | Probe script step 0 TRƯỚC phase-02; FAIL → fallback manual keyword→tool dispatch (document phase-02)                                 |
| R4-sec/H2 | Boot skip HMAC verify (`NODE_ENV !== production`) / empty `APP_SECRET` → forge signature                     | **Critical** | Boot-time assert non-empty secret khi `FB_BOT_ENABLED=true`; `verifyFbSignature` reject empty secret độc lập; KHÔNG có env-skip path |
| —         | Env validate fail silent → webhook 500 mập mờ                                                                | Medium       | `config.ts` fail-fast + log error structure lúc boot                                                                                 |
| —         | Dev commit `.env` thật (leak secret)                                                                         | High         | `.env` đã gitignore (verify); chỉ sửa `.env.example`                                                                                 |

> Scenario Critical/High từ scenario report đều thuộc phase 02-05 (logic). Phase 01 chỉ scaffold nên không reference #ID.

## Security Considerations

- `FB_APP_SECRET`, `FB_PAGE_ACCESS_TOKEN` = secret ≥32 bytes (code-standards: Secret ≥64 bytes khuyến nghị nhưng FB cấp cố định → log caveat).
- KHÔNG log giá trị env thật — chỉ log prefix `EAA...` (mask).
- `FB_BOT_ENABLED=false` default → bot off cho đến khi setup xong (chống webhook public sớm).

## Next Steps

- Phase 02 sẽ fill `src/bot/state/`, `src/bot/llm/`, `src/bot/tools/`, `src/bot/messaging/` + Prisma migration.
- Phase 03 fill `src/channels/facebook-messenger.adapter.ts` + `src/routes/webhook/`.
