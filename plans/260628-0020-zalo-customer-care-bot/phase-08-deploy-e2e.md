# Phase 08 — Deploy (Dokku web+worker, domain verify, retention cron, health, E2E, multi-Zalo unpair, docs)

## Context Links

- Memory: `.claude/agent-memory/planner/.../deploy-dokku-production.md` (Dokku deploy conventions)
- Plan: `plan.md` (Go-live blockers: OA registration, DNS domain verification; Global Constraints: 2-process model, S7 pool, M5/M8 retention, S1 multi-Zalo)
- Phase 01: Procfile `worker:`, `DATABASE_CONNECTION_LIMIT`; Phase 02: webhook route + OA client + inboxConsumer
- OA research: `researcher-260628-0100` (domain DNS TXT verification, token 25h, Germany-host-OK)
- Red-team: S1 (multi-Zalo unpair), S4 (allowlist fail-close verify), S5 (redact), S6 (price-gate), S7 (pool), M5/M8 (retention)

## Overview

- **Priority**: P1
- **Status**: pending
- **Effort**: 3h
  Ship to Dokku as **2 processes**: `web:` (existing nitro CRM — now also serves public `POST /webhook/zalo`) + `worker:` (always-on BotInbox consumer). Configure OA env (secrets 0600 + backup-exclude), DNS domain verification, BotMessageLog retention cron, /healthz localhost-only, pool sizing, E2E matrix, multi-Zalo admin unpair command, docs.

## Key Insights

- **No cred-file crown jewel** (OA = refreshable tokens, not session cred like zca-js). Tokens (`ZALO_OA_ACCESS_TOKEN`, `ZALO_OA_SECRET_KEY`) = secrets in Dokku config + secret store 0600 + backup-exclude.
- Webhook = public HTTPS route on web CRM (already TLS on Dokku). Zalo needs **DNS TXT domain verification** before approving webhook URL (OA research §7).
- Germany host OK — no VN proxy/VPS needed (removes all zca-js geo risk).
- Procfile `dokku ps:scale crm worker=1`. Worker crash → Dokku auto-restart. Zero-downtime worker restart (web keeps serving webhooks).
- **S7 pool sizing**: `DATABASE_CONNECTION_LIMIT` (web) + `worker connection_limit=8` ≤ Postgres max_connections − headroom. Monitor `pg_stat_activity`.
- **M5/M8 retention**: `BotMessageLog` purged on cron (`BOT_MESSAGE_LOG_RETENTION_DAYS=30`). Also `BotInbox` (processed DONE/FAILED) purge.
- **S1 multi-Zalo unpair**: admin CLI/server-fn command `bot:unpair <oaUserId|customerId>` → clears `Customer.oaUserId` + resets `BotSession`→GUEST (lets user re-pair new Zalo). Document policy: 1 oaUserId = 1 customer; re-pair requires admin unpair first (phase-05 default blocks re-pointing an already-linked customer).
- /healthz: **localhost-only** (Dokku internal) — public exposure leaks DB/zalo/token status.

## Requirements

### Functional

- Procfile: `web: node .output/server/index.mjs` (serves CRM + webhook) + `worker: node .output/server/worker.mjs`.
- Worker build: esbuild standalone target (phase-01 `worker:build` script); verify no nitro/router import leak.
- OA env on Dokku: `ZALO_OA_APP_ID`, `ZALO_OA_SECRET_KEY`, `ZALO_OA_ACCESS_TOKEN`, `ZALO_OA_REFRESH_TOKEN`, `GEMINI_API_KEY`, `DATABASE_URL_WORKER?connection_limit=8`, `DATABASE_CONNECTION_LIMIT`, `GEMINI_CONCURRENCY=5`, `ZALO_BOT_ALLOWLIST` (≥1), `BOT_MESSAGE_LOG_RETENTION_DAYS=30`, `ALERT_WEBHOOK_URL`, `PORT_HEALTH`.
- **DNS domain verification**: add TXT record for webhook domain (web CRM public URL); confirm Zalo OA dashboard approves.
- Secret store 0600 + backup-exclude for token env (or rely on Dokku config encryption + exclude config from offsite backup).
- Health HTTP server in worker (`src/zalo-bot/health.ts`) on `PORT_HEALTH`, **bound localhost only**.
- **Retention cron** (`src/zalo-bot/retention.ts`): daily purge `BotMessageLog` older than N days + `BotInbox` DONE/FAILED older than N.
- **Multi-Zalo admin unpair** (`src/zalo-bot/admin/unpair.ts`): server-fn or CLI → clear `Customer.oaUserId` + `BotSession`→GUEST + AuditLog `bot_unpair`.
- Alert hooks: on `allowlist-empty` (S4), `db:down` sustained, token-refresh-fail, price-gate storm (S6) → notifyAdmin.
- E2E matrix vs live OA test follower covering all MVP criteria.

### Non-functional

- Zero-downtime: worker restart ≠ kill web (webhook always answers 200).
- Worker crash → Dokku auto-restart.
- Migration deploy order: web first (prisma migrate), then worker.
- /healthz not reachable from public internet (Nginx/Dokku firewall — localhost/Dokku-internal only).

## Architecture — Deploy Topology

```mermaid
flowchart TB
    subgraph Dokku host
        PG[(Postgres — shared)]
        WEB[web: nitro CRM + POST /webhook/zalo — public TLS]
        WORKER[worker: zalo-bot inboxConsumer — NEW]
        WEB --- PG
        WORKER --- PG
        WORKER -.->|PORT_HEALTH localhost-only| HC[/healthz JSON]
        RET[retention cron — daily] --- PG
    end
    ZALO[Zalo OA servers] <-->|HTTPS webhook + sendMessage| WEB
    WEB -->|BotInbox row| PG
    WORKER -->|poll BotInbox| PG
    WORKER -->|sendMessage via OA client| ZALO
    WORKER <--> GEM[Gemini API]
    ALERT[Admin alert channel] <--- WORKER
    DNS[DNS TXT domain verify] --> ZALO
```

## Related Code Files

**Create:**

- `src/zalo-bot/health.ts` — tiny HTTP server (localhost), `/healthz` JSON: `{inboxConsumer, db, gemini, token, uptime}`.
- `src/zalo-bot/retention.ts` — `runRetentionPurge()` (cron daily): delete `BotMessageLog` < now−N, `BotInbox` DONE/FAILED < now−N.
- `src/zalo-bot/admin/unpair.ts` — `unpairBot({oaUserId?, customerId?})` server-fn (admin-only) + AuditLog `bot_unpair`.
- `src/zalo-bot/alerts.ts` — `notifyAdmin(level, msg)` (webhook/email; reuse CRM alert infra); dedupe 15min.
- `src/zalo-bot/e2e/e2e-matrix.md` — manual E2E checklist mapping to MVP criteria.
- `docs/zalo-bot-ops.md` — runbook: OA token rotation, DNS re-verify, multi-Zalo unpair, retention, demand-check, allowlist edit.

**Modify:**

- `Procfile` — confirm `worker:` line (phase 01).
- `vite.config.ts` / build script — confirm worker entry (phase 01 `worker:build`).
- `.env.example` — all OA + pool + retention + alert env.
- `docs/system-architecture.md` — add 2-process OA webhook diagram.
- `docs/codebase-summary.md` — add `src/zalo-bot/` section.
- `docs/project-roadmap.md` + `docs/project-changelog.md` — record bot MVP (OA pivot).

## Implementation Steps

1. Build wiring: confirm `worker:build` (esbuild standalone) emits `.output/server/worker.mjs`; grep verify no `createServerFn`/nitro/router import; smoke boot.
2. `health.ts`: `http.createServer` on `PORT_HEALTH` bound `127.0.0.1` (localhost-only); `/healthz` → aggregate inboxConsumer status + prisma ping + gemini ping (cached 30s) + token-manager status → JSON 200 or 503.
3. `retention.ts`: `prisma.botMessageLog.deleteMany({where:{createdAt:{lt: cutoff}}})` + `prisma.botInbox.deleteMany({where:{status:{in:['DONE','FAILED']}, receivedAt:{lt: cutoff}}})`. Wire into worker bootstrap as `setInterval(24h)`.
4. `admin/unpair.ts`: `prisma.$transaction` → `customer.update({where:{id:customerId}, data:{oaUserId:null}})` + `botSession.updateMany({where:{oaUserId}, data:{state:'GUEST', customerId:null, history:null}})` + `writeBotAudit({action:'bot_unpair', meta:{oaUserId, customerId}})`. Expose as admin server-fn (reuse CRM auth) and/or Dokku `dokku run crm worker node ... --unpair <id>`.
5. `alerts.ts`: `notifyAdmin` posts to `ALERT_WEBHOOK_URL`; dedupe same alert 15min. Wire into allowlist-empty (S4), db-down, token-refresh-fail, price-gate storm.
6. Dokku config: `dokku config:set crm ZALO_OA_APP_ID=... ZALO_OA_SECRET_KEY=... ZALO_OA_ACCESS_TOKEN=... ZALO_OA_REFRESH_TOKEN=... GEMINI_API_KEY=... DATABASE_CONNECTION_LIMIT=10 'DATABASE_URL_WORKER=<url>?connection_limit=8' GEMINI_CONCURRENCY=5 'ZALO_BOT_ALLOWLIST=oa1,oa2' BOT_MESSAGE_LOG_RETENTION_DAYS=30 PORT_HEALTH=8XXX ALERT_WEBHOOK_URL=...`; `dokku ps:scale crm worker=1`.
7. Token secret store: place OA tokens in Dokku config (encrypted at rest) OR secret file `/var/lib/dokku/data/storage/crm/zalo-oa/tokens.json` 0600 + backup-exclude list entry. Verify restore excludes it.
8. DNS domain verification: add TXT record per Zalo OA dashboard for the web CRM public domain; confirm OA dashboard → webhook URL approved.
9. /healthz firewall: confirm Nginx/Dokku routes block external `:PORT_HEALTH` (localhost-only); curl from non-local → refused.
10. Deploy: migrate (web) → scale worker → send test DM from admin's test follower → verify webhook 200 + BotInbox row + worker echo reply via OA.
11. E2E matrix (manual, test follower): execute each MVP criterion (price lookup, pairing, GUEST-blocked, debt-with-partial-payment, media ack, dedup, allowlist fail-close, price-gate block); record pass/fail in `e2e-matrix.md`.
12. Docs updates (system-architecture, codebase-summary, roadmap, changelog, ops runbook).
13. Phase-00 demand-gate decision sign-off recorded (Full/keyword/abandon).

## Todo Checklist

- [ ] worker.mjs builds standalone (grep: no `createServerFn`/nitro/router import)
- [ ] Procfile web + worker both present
- [ ] `dokku ps:scale crm worker=1` succeeds, worker green
- [ ] webhook route public + returns 200 (no CRM auth)
- [ ] **DNS TXT domain verification approved by Zalo OA dashboard**
- [ ] health `/healthz` 200 with inboxConsumer=db=gemini=token=ok; **non-local curl refused**
- [ ] `DATABASE_URL_WORKER connection_limit=8`; `pg_stat_activity` web+worker within pool (S7)
- [ ] **OA tokens 0600 / Dokku config + excluded from backup tarball (verify)**
- [ ] **retention cron runs: BotMessageLog + BotInbox purged > N days (M5/M8)**
- [ ] **multi-Zalo unpair: `bot:unpair <customerId>` clears oaUserId + session→GUEST + AuditLog (S1)**
- [ ] **allowlist-empty fail-close verified live: unset → 0 replies + admin alert (S4)**
- [ ] **price-gate verified live: forced hallucinated price → blocked + alert (S6)**
- [ ] E2E matrix: all MVP criteria pass (GUEST-blocked, pairing race, debt-with-partial-payment F1, media ack, dedup)
- [ ] docs updated (architecture, summary, roadmap, changelog, ops runbook)
- [ ] phase-00 demand decision recorded

## Success Criteria (MVP sign-off — from plan.md)

- [ ] Web + worker boot; webhook returns 200 on valid HMAC, 401 on bad.
- [ ] Allowlist fail-close: empty/unset → block ALL + alert (S4); off-list → silent.
- [ ] GUEST price lookup matches CRM UI 100%.
- [ ] `DH-1234` pairing atomic; PAIRED acknowledged by name; uniform error on fail (F2).
- [ ] GUEST financial-tool call → blocked (CI boundary + live).
- [ ] PAIRED sees only own orders (session.customerId bound).
- [ ] **getOutstandingDebt subtracts partial Transaction payments (F1-debt).**
- [ ] Reply >2000 char → chunked ≤800, inter-chunk delay.
- [ ] Photo/voice → acknowledged.
- [ ] **Hallucinated price (no function_call) → BLOCKED + canned + alert (S6).**
- [ ] DB/Gemini down → warm VN fallback, 0 stack.
- [ ] Logs redacted (no raw phone/amount) (S5); BotMessageLog retention cron (M5/M8).
- [ ] **/healthz localhost-only; OA tokens 0600 + backup-exclude.**

## Risk Assessment

| Risk                                                      | L×I          | Mitigation                                                                                                        |
| --------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------- |
| Worker build leaks nitro/router                           | Med×Med      | esbuild standalone + `--external`; grep verify; smoke boot.                                                       |
| **PG pool exhaustion (web+worker) (S7)**                  | Med×High     | worker `connection_limit=8`; web `DATABASE_CONNECTION_LIMIT=10`; monitor `pg_stat_activity`; PgBouncer if needed. |
| **DNS domain verification fails (OA webhook unapproved)** | Med×High     | Add TXT early; Zalo dashboard re-check; webhook 200 only after approval.                                          |
| **OA token expiry unhandled → bot silent**                | Med×Med      | tokenManager 25h refresh + 401-retry; alert on refresh-fail.                                                      |
| **Token leak via backup**                                 | Med×Critical | Dokku config (encrypted) or 0600 secret file + backup-exclude; verify restore.                                    |
| **BotMessageLog unbounded growth (M5/M8)**                | Med×Med      | Retention cron daily; default 30d.                                                                                |
| **/healthz public → status leak**                         | Low×High     | localhost bind; Nginx block external.                                                                             |

## Security Considerations

- OA tokens = secret (not crown-jewel like zca-js cred, but still sensitive) — 0600 + backup-exclude + rotatable. Runbook documents rotation.
- **/healthz localhost-only** — public exposure leaks DB/zalo/token health to attackers.
- **S4 allowlist fail-close verified live** — unset allowlist must block ALL + alert (prevents misconfigured public leak).
- **M5/M8 retention** — BotMessageLog + BotInbox purged; reduces PII surface over time.
- ALERT_WEBHOOK_URL treated as secret (never logged).
- S1 multi-Zalo: documented policy (1 oaUserId = 1 customer; re-pair needs admin unpair).

## Next Steps

- Post-MVP (out of scope, document only): write-tools (place order via bot), Redis-backed BotInbox if PG-poll becomes bottleneck, voice STT / photo OCR, multi-OA scaling, CRM UI debt-formula reconciliation (plan.md open Q #1).

## Interfaces

**Consumes:** `inboxConsumer` status, `tokenManager` status, `prisma`, `GEMINI_API_KEY`, Dokku env, `writeBotAudit`.
**Produces:**

- `export function startHealthServer(port: number): http.Server` (localhost-bound)
- `export interface HealthStatus { inboxConsumer: 'running'|'stopped'; db: 'ok'|'down'; gemini: 'ok'|'down'; token: 'ok'|'expiring'|'refresh_failed'; uptime: number; }`
- `export function notifyAdmin(level: 'warn'|'critical', msg: string): Promise<void>`
- `export async function runRetentionPurge(): Promise<{deletedMessages: number; deletedInbox: number}>`
- `export async function unpairBot(input: {oaUserId?: string; customerId?: number}): Promise<void>` (admin-only)
- Live `web:` + `worker:` on Dokku; `/healthz` localhost; ops runbook `docs/zalo-bot-ops.md`.
