---
title: "Facebook Messenger CSKH Bot (NoelFoods CRM)"
description: "Bot CSKH read-only kênh Messenger: webhook → LLM tool-calling query CRM → reply. 3-state auth SĐT. Tạo src/bot/ core dùng chung cho Zalo sau."
status: code-complete (App Review + Live pending user — phase 06 external)
priority: P1
effort: 41h
branch: main
blocks: [20260628-0020-zalo-customer-care-bot]
tags: [feature, backend, api, auth, integration, facebook, bot, llm]
created: 2026-06-28
---

## Overview

Bot CSKH **read-only** trên kênh Facebook Messenger cho NoelFoods CRM. Khách nhắn Page → webhook (TanStack Start Server Route) → LLM Withly router tool-calling query Prisma real-time → reply. Auth PII = SĐT (3-state GUEST/PAIRING/PAIRED). Pairing persist `Customer.facebookPsid` (opaque, không PII) để pair 1 lần; cùng schema thêm `zaloId` (DRY cho Zalo sau).

Phạm vi MVP: **tra cứu + tư vấn**, KHÔNG tạo đơn (YAGNI). Catalog nhỏ stuff vào system prompt; tool query real-time cho giá/tồn/nợ → số chính xác 100%, không RAG.

**Release 2 phase bắt buộc**: Phase A (01-05) build + test Developer mode (0 App Review) → Phase B (06) App Review → Live.

**Tạo mới `src/bot/` core (channel-agnostic)** + `src/channels/facebook-messenger.adapter.ts` + `src/routes/webhook/facebook-messenger.ts`. Core dùng chung cho Zalo bot sau (plan `20260628-0020-zalo-customer-care-bot` bị block bởi plan này).

## Global Constraints

Binding facts — copy verbatim vào mọi phase file. Vi phạm = revert.

- **Stack**: TanStack Start `@tanstack/react-start@^1.168.26` + `@tanstack/react-router@^1.170.16`. Prisma 7 (Postgres). KHÔNG Express. Nitro preset `node-server` → `.output/server/index.mjs`.
- **LLM**: Withly router (`src/server/llm-service.server.ts`), OpenAI-compatible `/chat/completions`, tool calling. Env `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_CHAT_MODEL` đã có.
- **Graph API version**: `v23.0` (FB_BOT: pin exact `FB_GRAPH_API_VERSION=v23.0`; researcher đề cập v25 mới nhất 2026-02 nhưng design chốt v23.0 — chốt cứng).
- **File conventions**: kebab-case, <200 dòng/module (vượt → tách concern). Component PascalCase, fn/hook camelCase, constant UPPER_SNAKE.
- **Server fn rules**: `createServerFn` chỉ trong `*.functions.ts`; server-only import (`@/server/*`, `*.server.ts`) CHỈ trong handler BODY không builder chain; default-deny `getCurrentUser()` / `requireAdmin()`. **Webhook = Server Route KHÔNG server fn** (public, HMAC verify thay auth user).
- **Money**: `Int` VND đồng, không float. Tồn kho = append-only `InventoryMovement`, compute-on-read `SUM(delta)`. Giá/tồn **luôn query real-time, KHÔNG cache**.
- **PII / Memory**: Bot **no-store message** (in-memory ephemeral ring buffer per PSID, TTL `FB_CONVO_TTL_MIN`). KHÔNG log raw SĐT (mask/hash). Persist duy nhất `Customer.facebookPsid` (opaque Page-Scoped ID, không phải PII như SĐT).
- **[R8-sec] SĐT server-side ONLY**: Raw SĐT KHÔNG bao giờ rời server — KHÔNG vào LLM request body, KHÔNG log raw (mask ở mọi sink). Tool `getCustomerByPhone` resolve SĐT → `customerId` server-side (Prisma query), LLM nhận chỉ customer data DTO (đơn/nợ/profile KHÔNG raw SĐT). **Withly = data processor** cho customer order data — khai báo trong App Review data handling (KHÔNG "no sharing", perjury nếu false).
- **Facebook permissions**: `pages_messaging` + `pages_manage_metadata` (cả 2 cần App Review Advanced Access) + `pages_show_list` (Standard Access auto).
- **24h messaging window**: Reply chỉ trong 24h sau tương tác cuối khách. Message Tags deprecated 10/02/2026 → KHÔNG rely tags. KHÔNG proactive outreach. **[R2-arch]** `isWithin24h` wire TRƯỚC mỗi `send()` trong `processMessage`.
- **Webhook security**: HMAC SHA256 verify `X-Hub-Signature-256` với `FB_APP_SECRET` BẮT BUỘC mỗi POST (skip = inject data, scenario #8.3). GET verify `hub.verify_token` constant-time compare `FB_VERIFY_TOKEN`. Dedupe `mid` in-memory TTL 5p (#3.1). **[R2-sec]** HMAC tính trên **raw body byte-exact** (`request.text()` 1 lần, cache cho handler) — verify Nitro KHÔNG auto-consume. **[R4-sec]** Boot assert secret non-empty + `verifyFbSignature` reject empty secret (KHÔNG env-skip path). **[R9-sec]** Send API token ưu tiên Authorization header `Bearer` (KHÔNG query string).
- **Fire-and-forget**: POST ack 200 NGAY (FB timeout ~3-5s), process async `.catch()` (KHÔNG unhandled rejection crash Node). Restart giữa process = mất msg đó (acceptable, khách gửi lại).
- **Auth pairing**: Tool data cá nhân (`getCustomerByPhone`, `getActiveOrders`, `getOutstandingDebt`) chỉ enable khi PAIRED. Guest không có tool customer → chống đoán SĐT (#1.1, #8.1, #8.5). **[R1-sec]** `pairByPhone` validate SĐT (`validatePhone`) + filter `phone != ""` trước query (tránh match khách default empty phone). **[R3-sec]** Rate-limit pairing 3/15p per PSID + AuditLog fail spike. SĐT-only = inherent risk; OTP SMS phase sau (out of scope MVP).
- **YAGNI/KISS/DRY**: Core `src/bot/` channel-agnostic; FB là channel impl #1, Zalo impl #2 reuse core.

## Cross-Plan Dependencies

| Plan                                                | Loại                   | Ghi chú                                                                                                                                                                                         |
| --------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20260628-0020-zalo-customer-care-bot`              | **blockedBy** plan này | Facebook tạo `src/bot/` core + `channel-adapter.ts` interface + 3-state + 5 tools. Zalo sau = thêm `src/channels/zalo-personal.adapter.ts` (zca-js worker) + reuse core. KHÔNG duplicate logic. |
| `20260627-2348-zalo-customer-care-bot` (brainstorm) | source ref             | Design Zalo đã APPROVED — Facebook mượn 3-state model, 5 tools spec, ChannelAdapter interface.                                                                                                  |

**[R8-arch / H6] DRY leak FB/Zalo container**: in-memory convo/pairing Map trong `src/bot/` **KHÔNG share** giữa FB web container (webhook-driven) + Zalo worker container (zca-js socket always-on, separate process). FB MVP OK (1 container always-on Dokku). **Zalo plan sau cần Redis/DB store** (`ConversationStore` interface: `InMemoryStore` cho FB, `RedisStore`/`DbStore` cho Zalo) — refactor khi đến Zalo, KHÔNG fix ở đây (YAGNI).

## Phases

| Phase | File                                                                          | Effort | Status                                 | Mô tả                                                                                                                                                                                                  |
| ----- | ----------------------------------------------------------------------------- | ------ | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 01    | [phase-01-env-and-core-scaffold](phase-01-env-and-core-scaffold.md)           | 5h     | ✅ done                                | Env vars + **[R1-arch] Withly tool-calling probe PASS** + scaffold `src/bot/` + `src/channels/` + boot assert secret                                                                                   |
| 02    | [phase-02-schema-and-bot-core](phase-02-schema-and-bot-core.md)               | 12h    | ✅ done                                | Prisma migration `facebookPsid`+`zaloId` + core (state/llm/tools/messaging) + **[R1-sec] validate phone** + **[R3-sec] rate-limit pairing** + **[R8-sec] DTO no raw phone** + **[R10-arch] đúng enum** |
| 03    | [phase-03-webhook-and-fb-adapter](phase-03-webhook-and-fb-adapter.md)         | 8h     | ✅ done                                | Server Route GET verify + POST HMAC **[R2-sec] raw body byte-exact (bug hex decode fix)** + **[R9-sec] Bearer header** + dedupe + Send API + FB adapter                                                |
| 04    | [phase-04-wire-core-and-convo-memory](phase-04-wire-core-and-convo-memory.md) | 7h     | ✅ done                                | Convo memory ring buffer + **[R2-arch] 24h guard** + **[R5-sec] PII redact transition** + **[R7-sec] mask mọi sink** + **[R13-arch] tighten needsPairing** + rate-limit                                |
| 05    | [phase-05-e2e-test-developer-mode](phase-05-e2e-test-developer-mode.md)       | 6h     | ✅ done                                | Unit+integration tests (54 pass) + smoke HMAC/signed_request + so khớp số liệu CRM + manual checklist                                                                                                  |
| 06    | [phase-06-app-review-and-live](phase-06-app-review-and-live.md)               | 3h     | ✅ code done (App Review pending user) | **[R8-sec] privacy story data processor** + **[R12-arch] Business Verification** + data-deletion + screencast + Live                                                                                   |

**Phase A (01-05)**: build + test Developer mode, 0 App Review. **Phase B (06)**: App Review → Live.

## Dependencies

```mermaid
flowchart LR
  P1[01 env+scaffold] --> P2[02 schema+core]
  P2 --> P3[03 webhook+adapter]
  P3 --> P4[04 wire core+memory]
  P4 --> P5[05 e2e dev mode]
  P5 --> P6[06 app review+live]
```

- 02 cần 01 (scaffold dir + env).
- 03 cần 02 (core để wire; schema sẵn).
- 04 cần 03 (adapter + webhook hiện diện).
- 05 cần 04 (full pipeline chạy được).
- 06 cần 05 (bot hoạt động thật trước khi review).

**External (user làm)**: Facebook Business App + Page Access Token + screencast (Phase 06).

## Red Team Review

Reports:

- Security: [`plans/reports/redteam-security-260628-facebook-cskh-bot.md`](../reports/redteam-security-260628-facebook-cskh-bot.md) — 13 findings (4 Critical).
- Architect: [`plans/reports/redteam-architect-260628-facebook-cskh-bot.md`](../reports/redteam-architect-260628-facebook-cskh-bot.md) — 17 findings (3 blockers).

### Blockers resolved (Critical — C1-C5)

- **C1 / R1-sec**: `pairByPhone` validate SĐT (`validatePhone`) + filter `phone != ""` trước query → không pair nhầm khách default empty phone. Patch phase-02.
- **C2 / R3-sec**: Rate-limit pairing 3/15p per PSID + AuditLog fail spike + admin revoke note (`UPDATE Customer SET facebookPsid=NULL`). Document OTP = phase sau. Patch phase-02 + phase-06.
- **C3 / R8-sec**: SĐT server-side only; tool `getCustomerByPhone` trả DTO không raw phone; LLM KHÔNG nhận raw SĐT. Privacy story sửa: Withly = data processor (KHÔNG "no sharing"). Patch phase-02 + phase-06 + Global Constraints.
- **C4 / R1-arch**: Withly tool-calling probe `scripts/probe-withly-tools.ts` TRƯỚC phase-02. FAIL → fallback manual keyword→tool dispatch. Patch phase-01.
- **C5 / R2-arch**: `isWithin24h` wire TRƯỚC mỗi `send()` trong `processMessage`. Patch phase-04 (define phase-03).

### High resolved (H1-H8)

- **H1 / R2-sec**: HMAC raw body byte-exact (`request.text()` 1 lần, smoke `openssl dgst`). Patch phase-03.
- **H2 / R4-sec**: Boot assert secret non-empty + `verifyFbSignature` reject empty secret (KHÔNG env-skip). Patch phase-01 + phase-03.
- **H3 / R5-sec**: `clearHistory(key)` khi state transition PAIRED→GUEST (redact PII). Patch phase-04.
- **H4 / R7-sec**: `maskPii` + `logBot` wrapper áp dụng mọi sink (console/errorMiddleware/Sentry/LLM body log). Patch phase-04.
- **H5 / R9-sec**: Send API token qua Authorization header (KHÔNG query string). Patch phase-03.
- **H6 / R8-arch**: in-memory Map KHÔNG share FB/Zalo container — Zalo cần Redis/DB (document, KHÔNG fix MVP). Patch Cross-Plan Dependencies.
- **H7 / R10-arch**: verify schema thật `OrderStatus={PROCESSING,DONE,CANCELLED}`, `Order.payment: PaymentStatus={PAID,DEBT}`. Scope tool đúng field. Patch phase-02.
- **H8 / R13-arch**: tighten `needsPairing` regex (context "đơn của tôi/tui") + hybrid marker, tránh "đơn giá"/"nợ gì". Patch phase-04.

### Positives verified

- v23.0 Graph API pin ĐÚNG (researcher nói v25 sai — search confirm v23.0 latest).
- TanStack Server Route syntax `createFileRoute(...)({server:{handlers:{GET,POST}}})` verified đúng docs phiên bản.
- HMAC constant-time + raw body (R2-sec aside encoding drift).
- Tool-gate dispatch check `ctx.state` (KHÔNG trust LLM tool list) — đúng #8.1.
- Idempotent pairing `$transaction WHERE facebookPsid IS NULL` — đúng #9.2.

### Chưa resolve (out of scope MVP, document rõ)

- **R3-sec OTP pairing**: SĐT-only inherent risk — rate-limit + audit mitigate, KHÔNG triệt tiêu. OTP SMS = phase sau Live.
- **R5-arch `@@unique([phone])` migration**: duplicate phone cần cleanup data trước. Tech debt note, KHÔNG block MVP.
- **R12-arch Business Verification**: cần MST NoelFoods + domain verify — user chuẩn bị trước submit (checklist phase-06).
- **R14-arch monitoring alert channel**: `logBot` wrapper + `/health` + UptimeRobot basic; Telegram/email alert concrete = phase sau nếu bot chết.
- **X1 PSID→Customer reversibility admin tool**: MVP dùng psql/CRM UI, KHÔNG build `/admin/bot/pairings` riêng.
- **X3 username enumeration** (`not_found` vs `duplicate` vs `inactive`): accept MVP, mitigate phase sau bằng generic message.
