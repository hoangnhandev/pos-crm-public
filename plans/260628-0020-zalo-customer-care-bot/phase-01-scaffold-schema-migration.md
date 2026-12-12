# Phase 01 — Scaffold + schema migration (OA: oaUserId, BotInbox queue, pool, Procfile)

## Context Links

- Plan: `plan.md` (root — Global Constraints: 2-process model, pool ≥ concurrency)
- Phase-00: demand-gate unblocks this phase.
- Schema: `prisma/schema.prisma` (Customer ~175, Order 190, Transaction 264, enum style UPPERCASE)
- DB singleton: `src/server/db.server.ts` (Prisma 7 + `@prisma/adapter-pg`, no explicit pool config today)
- Code standards: `docs/code-standards.md` (`src/lib/*.server.ts`, `src/server/*.server.ts`, kebab-case, try/catch, <200 lines/file)

## Overview

- **Priority**: P1
- **Status**: pending
- **Effort**: 5h
  Scaffold `src/zalo-bot/` worker module + webhook route stub. Add schema (OA): `Customer.oaUserId`, `BotSession`, `BotInbox` (queue), `BotMessageLog`, enums. Wire Dokku Procfile `worker:`. Edit `db.server.ts` for worker pool `maxConnections`. OA env vars. **No runtime behavior — structure + additive migration only.** Web CRM unchanged.

## Key Insights

- **Identity rename**: `oaUserId String?` (NOT zaloId) — stable per OA follower (webhook `sender.id`). Unique on Customer = 1-1 lazy pair.
- **`Order.code @unique` already exists** (DH-NNNN, schema line 192) — pairing anchor, no change.
- **2-process model (S7)**: webhook lives in **web CRM nitro** (public TLS, already on Dokku); worker is separate Procfile process consuming `BotInbox`. Worker imports only `db.server.ts` + `src/zalo-bot/*` — NEVER nitro/router (`src/routes/*`, `createServerFn`).
- **`Transaction`(INCOME, refType=Order, refId=order.id)** records partial payments (pos.functions.ts:107, orders.functions.ts:49) — phase-05 debt fix depends on this; no schema change needed.
- Pool invariant: `worker connection_limit ≥ Gemini concurrency cap (5) + headroom (3)` → set worker `connection_limit=8` (S7).
- Reuse existing `AuditLog` (M7) — `userId=null`, `meta={oaUserId}` — no new audit table.

## Requirements

### Functional

- `src/zalo-bot/` directory with stub modules (empty exports OK — structure only).
- `Customer.oaUserId String? @unique` (+ `@@index([oaUserId])`).
- `BotSession` table: `oaUserId` PK, `state` enum, `customerId?`, `history Json?`, `lastMessageAt`, timestamps.
- `BotInbox` table (queue): `id`, `oaUserId`, `msgId String @unique`, `payload Json`, `status` enum (PENDING/DONE/FAILED), `receivedAt`, `processedAt?`.
- `BotMessageLog` table: `oaUserId`, `direction`, `msgId?`, `contentRedacted`, `toolCalled?`, `errorFlag`, `createdAt`.
- Procfile gains `worker: node .output/server/worker.mjs` (keep `web:`).
- `db.server.ts`: worker-pool aware `maxConnections` (env-driven).
- `.env.example` documents OA env vars.

### Non-functional

- Migration reversible + **additive** (`prisma migrate dev --name add_zalo_oa_bot_tables`).
- No breaking change to web CRM (nullable fields only).
- Worker entry standalone-bundleable (esbuild target — phase-08 hardens; phase-01 just defines entry path).
- Enum style matches existing (UPPERCASE: `OrderStatus`, `TransactionType`).

## Architecture

```mermaid
flowchart TD
    subgraph CRM repo
        SCH[prisma/schema.prisma] --> MIG[migrations/add_zalo_oa_bot_tables]
        DB[src/server/db.server.ts — Prisma singleton + pool] --> ZB[src/zalo-bot/ worker]
        DB --> WB[src/zalo-bot/webhook — stub, phase-02 fills]
    end
    ZB --> WORKER[worker.ts entry — Procfile worker:]
    WORKER -->|shares| DB
    WB -->|shares| DB
```

## Related Code Files

**Modify:**

- `prisma/schema.prisma` — add `oaUserId` to Customer; add `BotSession`, `BotInbox`, `BotMessageLog`; enums `BotUserState`, `BotMessageDirection`, `BotInboxStatus`.
- `src/server/db.server.ts` — honor `DATABASE_CONNECTION_LIMIT` env (worker=8, web=default); pass to `PrismaPg` if supported, else document `?connection_limit` query param convention.
- `Procfile` — add `worker: node .output/server/worker.mjs`.
- `package.json` — add `worker:dev` (tsx watch), `worker:build` (esbuild) scripts. (No zca-js dep — OA uses native `fetch`.)
- `.env.example` — OA env (see Implementation Steps 8) + `DATABASE_CONNECTION_LIMIT`, `DATABASE_URL_WORKER`, `GEMINI_MODEL=gemini-2.5-flash`, `ZALO_SEND_CHUNK_MAX=800`, `ZALO_BOT_ALLOWLIST`, `ZALO_BOT_OFFLIST_BLOCK=silent`, `BOT_HISTORY_RETENTION_DAYS=30`, `BOT_MESSAGE_LOG_RETENTION_DAYS=30`, `GEMINI_CONCURRENCY=5`.

**Create:**

- `src/zalo-bot/worker.ts` — worker entry stub (`import './bootstrap'`).
- `src/zalo-bot/bootstrap.ts` — placeholder init (filled phase 02+).
- `src/zalo-bot/config.ts` — typed env loader (zod), validates required OA vars when bot enabled.
- `src/zalo-bot/README.md` — short ops doc (2-process model, env, run commands).
- `migrations/<ts>_add_zalo_oa_bot_tables/migration.sql` (auto-generated).

**Delete:** none.

## Implementation Steps

1. Edit `prisma/schema.prisma`:
   - `Customer`: add `oaUserId String? @unique` + `@@index([oaUserId])`.
   - `enum BotUserState { GUEST PAIRING PAIRED }`.
   - `enum BotMessageDirection { INBOUND OUTBOUND }`.
   - `enum BotInboxStatus { PENDING DONE FAILED }`.
   - `model BotSession { oaUserId String @id, state BotUserState @default(GUEST), customerId Int?, customer Customer? @relation("CustomerBotSession", fields:[customerId], references:[id]), history Json?, lastMessageAt DateTime @default(now()), createdAt DateTime @default(now()), updatedAt DateTime @updatedAt, @@index([state]) @@index([lastMessageAt]) }`.
   - `model BotInbox { id Int @id @default(autoincrement()), oaUserId String, msgId String @unique, payload Json, status BotInboxStatus @default(PENDING), receivedAt DateTime @default(now()), processedAt DateTime?, error String?, @@index([status]) @@index([receivedAt]) }`.
   - `model BotMessageLog { id Int @id @default(autoincrement()), oaUserId String, direction BotMessageDirection, msgId String?, contentRedacted String, toolCalled String?, functionCallHadError Boolean @default(false), errorFlag Boolean @default(false), createdAt DateTime @default(now()), @@index([oaUserId]) @@index([createdAt]) }`.
2. Run `prisma migrate dev --name add_zalo_oa_bot_tables` (review SQL — verify additive, nullable columns).
3. `src/zalo-bot/config.ts`: zod schema validating `ZALO_OA_APP_ID`, `ZALO_OA_SECRET_KEY`, `ZALO_OA_ACCESS_TOKEN`, `ZALO_OA_REFRESH_TOKEN?`, `ZALO_OA_CALLBACK_VERIFY_TOKEN?`, `GEMINI_API_KEY`, `DATABASE_URL_WORKER?`, etc. Export `loadBotConfig()` (throws if OA vars missing AND bot enabled).
4. `src/zalo-bot/worker.ts` + `bootstrap.ts` stubs (no-op log).
5. Edit `src/server/db.server.ts`: read `DATABASE_CONNECTION_LIMIT` env; if set, pass to `PrismaPg` options (or append `?connection_limit=` to URL if driver needs it). Document worker=8 default.
6. Edit `Procfile`: `web: node .output/server/index.mjs` (existing) + `worker: node .output/server/worker.mjs` (new).
7. Edit `package.json`: `"worker:dev": "tsx watch src/zalo-bot/worker.ts"`, `"worker:build": "esbuild src/zalo-bot/worker.ts --bundle --platform=node --format=esm --outfile=.output/server/worker.mjs --external:@prisma/client --external:@prisma/adapter-pg"`.
8. Update `.env.example` with all OA + pool + retention env vars (per Modify list).
9. Create `src/zalo-bot/README.md` (2-process model diagram, env table, `pnpm worker:dev`).

## Todo Checklist

- [ ] schema edited (4 additions: oaUserId, BotSession, BotInbox, BotMessageLog + 3 enums)
- [ ] migration applied + reviewed additive (no ALTER on existing NOT NULL)
- [ ] config.ts env loader compiles, throws on missing OA vars
- [ ] `db.server.ts` honors `DATABASE_CONNECTION_LIMIT`
- [ ] Procfile has `worker:` line
- [ ] `worker:dev`/`worker:build` scripts present
- [ ] `.env.example` updated (OA + pool + retention)
- [ ] web CRM still boots (`pnpm dev`) — no regression
- [ ] no zca-js dep introduced (grep package.json)

## Success Criteria

- `prisma migrate status` clean.
- `src/zalo-bot/` exists, `tsc` passes.
- Web CRM unchanged behavior (smoke test login + product page).
- `git diff prisma/schema.prisma` purely additive.
- Worker stub boots via `tsx src/zalo-bot/worker.ts` (logs placeholder).

## Risk Assessment

| Risk                                              | L×I      | Mitigation                                                                  |
| ------------------------------------------------- | -------- | --------------------------------------------------------------------------- |
| Migration breaks web CRM (existing Customer rows) | Low×High | `oaUserId` nullable, default null — no backfill. Test on staging DB.        |
| Procfile `worker:` breaks Dokku deploy            | Low×High | Dokku tolerates unused process type; phase-08 verifies `ps:scale worker=1`. |
| Pool misconfig (web+worker starve Postgres)       | Med×High | Worker `connection_limit=8` cap; phase-08 monitors `pg_stat_activity`.      |
| Prisma 7 enum casing mismatch                     | Low×Med  | Match existing UPPERCASE (`OrderStatus`, `TransactionType`).                |
| esbuild worker bundle leaks nitro/router          | Med×Med  | `--external` flags; phase-08 grep verify no `createServerFn`.               |

## Security Considerations

- OA env vars (`ZALO_OA_SECRET_KEY`, `ZALO_OA_ACCESS_TOKEN`, `ZALO_OA_REFRESH_TOKEN`) defined in `.env.example` as PLACEHOLDERS only — never committed real values (phase-08 sets Dokku config + 0600 secret store).
- `BotMessageLog.contentRedacted` — field name enforces intent; redact() lands phase-06.
- No credential file needed (OA = tokens, not session cred) — removes zca-js crown-jewel asset entirely.

## Next Steps

- → Phase 02 fills webhook route (nitro) + OA client + worker `BotInbox` consumer.
- → Phase 03 uses `BotSession` table.

## Interfaces

**Consumes:** `DATABASE_URL`, `src/server/db.server.ts` Prisma singleton. OA env vars.
**Produces:**

- `src/zalo-bot/config.ts`: `export interface BotConfig { databaseUrl: string; databaseConnectionLimit: number; oaAppId: string; oaSecretKey: string; oaAccessToken: string; oaRefreshToken?: string; geminiApiKey: string; geminiModel: string; geminiConcurrency: number; allowlist: string[]; offlistBlock: 'silent'|'reject'; sendChunkMax: number; sendInterchunkMs: number; historyRetentionDays: number; messageLogRetentionDays: number; }` + `export function loadBotConfig(): BotConfig`.
- New Prisma models via existing `prisma` singleton (`prisma.botSession`, `prisma.botInbox`, `prisma.botMessageLog`, `prisma.customer.update({data:{oaUserId}})`).
- `src/zalo-bot/worker.ts` default export (entry point for `worker:build`).
