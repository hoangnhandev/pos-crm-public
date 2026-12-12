# Phase 05 — Ops & Reliability

## Context Links

- Design: `plans/260625-noelfoods-crm-brainstorm/brainstorm-summary.md` (Phases 05, Risks, Decisions role-ready)
- Research 1: `plans/260625-noelfoods-crm/research/researcher-01-tanstack-backend.md` §5 (Dokku deploy), §8 (nitro version)
- Research 2: `plans/260625-noelfoods-crm/research/researcher-02-domain-patterns.md` §6 (AuditLog)
- Scenario gates: #13,#14,#22,#29,#30,#31,#32,#33,#38,#46,#48,#50
- Codebase: `Procfile` (Phase 00), `scripts/backup-db.sh` (Phase 00), `src/routes/cai-dat.tsx`, `prisma/schema.prisma` (User.role từ Phase 00)

## Overview

- **Priority**: P2
- **Status**: ✅ done
- **Effort**: 9h
- **Mô tả**: Dokku Node preset deploy end-to-end (Procfile, postgres:link, config:set env, letsencrypt). Backup pg_dump→gpg→offsite (**key offsite riêng**, daily cron). Email alerts. Monitoring. Rollback (Dokku). AuditLog display (`cai-dat`). Role mgmt (User.role, permission check middleware — role-ready cho >1 user). Postgres tuning.

## Key Insights

- Procfile `web: node .output/server/index.mjs` (Phase 00 đã scaffold). Build = Node buildpack (bun runtime optional — flag Phase 01 argon2).
- Backup: `pg_dump` → `gpg --encrypt` → offsite (R2/S3/USB). **GPG key offsite RIÊNG** (KHÔNG cùng VPS — nếu VPS compromised, key+data cùng lộ #50). Key lưu password manager / USB vật lý.
- Email alerts: SMTP (app password) hoặc Resend/Mailgun. Alert khi: backup fail N ngày, disk >80%, app crash loop, DB down.
- Dokku rollback: `dokku ps:rollback <app>` (previous image). Auto-restart on OOM (#30).
- AuditLog display: list/filter trên `cai-dat`, read-only (append-only đã enforce app-layer Phase 03).
- Role mgmt: User.role field có từ Phase 00 (ADMIN/STAFF). Phase 05 wire `requireRole` middleware (Phase 01 scaffold) cho admin-only fns (void invoice, manage users, settings). Permission check helper.
- 1 admin Phase đầu → role mgmt UI minimal (list users, change role) — role-ready cho khi thêm staff.
- Postgres tuning: `connection_limit` (Dokku shared?), `shared_buffers`, autovacuum. Monitor `pg_stat_statements`.

## Requirements

### Functional

- F1: Dokku deploy end-to-end: `git push dokku main` → build → run → `/health` 200 + HTTPS (letsencrypt).
- F2: `config:set` env: `DATABASE_URL` (postgres:link), `SESSION_SECRET`, `ADMIN_PASSWORD` (seed), `NODE_ENV=production`.
- F3: Backup daily cron: pg_dump → gpg encrypt → offsite upload. Retention (e.g. 30 ngày).
- F4: Backup verify: weekly test restore (decrypt + psql dry-run) + checksum.
- F5: Email alert on: backup fail, disk >80%, app down (`/health` check), DB error spike.
- F6: Dokku rollback documented + tested (`ps:rollback`).
- F7: AuditLog display route `cai-dat`: list (filter user/action/entity/date), read-only, pagination.
- F8: Role mgmt UI: list users, change role (ADMIN/STAFF), revoke-all-sessions. Admin-only (`requireRole("ADMIN")`).
- F9: `requireRole` middleware applied to admin-only server fns: voidInvoice, createCreditNote, manageUsers, settings, backup-trigger.
- F10: Postgres tuning checklist applied + documented.
- F11: Reset admin password script `scripts/reset-admin.ts` (Dokku CLI, Scenario #38) — documented runbook.

### Non-functional

- NF1: RPO ≤24h (daily backup), RTO ≤1h (restore + redeploy).
- NF2: GPG key offsite KHÔNG trên VPS (#50).
- NF3: Backup fail-loud (KHÔNG silent #31): alert + log + non-zero exit.
- NF4: AuditLog append-only verified (KHÔNG update/delete UI; app-layer enforce).
- NF5: `/health` public (no auth) cho monitoring probe.
- NF6: `<200 dòng/file`.

## Architecture

```
git push dokku main
  └─ Dokku Node buildpack → .output/server/index.mjs (nitro node preset Phase 00)
       └─ postgres:link noelfoods-db
       └─ config:set env (SESSION_SECRET, ADMIN_PASSWORD, NODE_ENV)
       └─ letsencrypt HTTPS
Cron daily:
  pg_dump → gpg encrypt (recipient offsite key) → R2/S3
  verify checksum; alert email if fail
Monitoring:
  /health probe (uptime) → alert if down
  disk usage > 80% → alert
  app crash loop → Dokku auto-restart + alert
cai-dat route:
  ├─ AuditLog list (read-only)
  ├─ User mgmt (admin-only, requireRole)
  └─ Settings (role-ready)
```

## Related Code Files

**Modify**:

- `Procfile` — verify `web: node .output/server/index.mjs` (Phase 00).
- `scripts/backup-db.sh` — extend: gpg encrypt + offsite upload + checksum + alert-on-fail.
- `src/routes/cai-dat.tsx` — wire AuditLog display + User mgmt UI (admin-only).
- `src/server/middleware.ts` (Phase 01) — verify/extend `requireRole(role)` compose with authMiddleware.
- Admin-only server fns (Phase 03/04): `voidInvoice`, `createCreditNote`, `deleteTransaction` → add `.middleware([requireRole("ADMIN")])` (compose).
- `prisma/schema.prisma` — no new model (User.role, AuditLog đã có). Optional migration 5 nếu thêm field.
- `docs/system-architecture.md` — append deploy + backup topology.
- `docs/code-standards.md` — append ops runbook section.

**Create**:

- `scripts/backup-db.sh` (extend Phase 00): gpg + offsite + checksum + alert hook
- `scripts/restore-db.sh` — decrypt + psql restore runbook (interactive confirm)
- `scripts/reset-admin.ts` — reset admin password (read new pass env/prompt, hash argon2id, update)
- `scripts/alert.sh` — email alert helper (SMTP/Resend curl), called on backup fail / disk / health
- `scripts/health-check.sh` — curl `/health`, alert if down
- `src/server/admin.ts` — admin-only server fns: `getAuditLogs`, `getUsers`, `updateUserRole`, `resetUserPassword`
- `src/server/audit-service.ts` — `logAction({userId, action, entity, entityId, before, after, ip})` (centralized — Phase 03 đã inline, refactor DRY)
- `src/components/admin/audit-log-table.tsx` — AuditLog list + filter + pagination
- `src/components/admin/user-mgmt-table.tsx` — User list + role change + revoke sessions
- `docs/deploy-runbook.md` — Dokku deploy step-by-step + rollback + env setup
- `docs/backup-runbook.md` — backup/restore/offsite key management + GPG
- `.dokku/` hoặc `app.json` — Dokku config hints (optional)

## Implementation Steps

1. **Dokku deploy** (research 1 §5):
   ```bash
   git remote add dokku dokku@<vps>:noelfoods-crm
   dokku apps:create noelfoods-crm
   dokku postgres:link noelfoods-db noelfoods-crm  # DATABASE_URL auto-set
   dokku config:set noelfoods-crm NODE_ENV=production SESSION_SECRET="$(openssl rand -base64 64)"
   dokku config:set noelfoods-crm ADMIN_PASSWORD="<initial>"  # for seed
   git push dokku main:main
   # post-deploy:
   dokku run noelfoods-crm bun run db:migrate
   dokku run noelfoods-crm bun run db:seed
   dokku letsencrypt:enable noelfoods-crm
   curl https://<domain>/health  # 200
   ```
2. **Procfile verify**: `web: node .output/server/index.mjs`. Test build on Dokku (Node buildpack).
3. **Backup script** `scripts/backup-db.sh`:
   ```bash
   #!/usr/bin/env bash
   set -euo pipefail
   TS=$(date -u +%Y%m%dT%H%M%SZ)
   OUT="backups/nf-$Ts.sql.gz.gpg"
   pg_dump --no-owner --clean --if-exists "$DATABASE_URL" | gzip | gpg --batch --yes --encrypt --recipient "$BACKUP_GPG_RECIPIENT" > "$OUT"
   sha256sum "$OUT" > "$OUT.sha256"
   # offsite upload (rclone/aws s3 cp)
   rclone copy "$OUT" "$OUT.sha256" "offsite:noelfoods-backup/"
   # retention: delete local >7d, offsite >30d
   find backups/ -name "nf-*.gpg" -mtime +7 -delete
   rclone delete --min-age 30d offsite:noelfoods-backup/
   # verify
   test -s "$OUT" || { scripts/alert.sh "Backup FAIL: empty $OUT"; exit 1; }
   ```
   Cron: `0 2 * * * cd /app && DATABASE_URL=... ./scripts/backup-db.sh >> logs/backup.log 2>&1`
4. **GPG key offsite** — generate key trên máy local (KHÔNG VPS), export pubkey → VPS (encrypt-only), privkey giữ password manager/USB. Document `docs/backup-runbook.md`. (#50)
5. **Restore script** `scripts/restore-db.sh`: interactive confirm, decrypt (needs privkey offsite), `psql` dry-run optional, full restore.
6. **Verify weekly**: decrypt latest backup, `pg_restore --list` or test DB restore → checksum match. Alert if N days no backup (#33).
7. **Email alert** `scripts/alert.sh`:
   ```bash
   curl -s "https://api.resend.com/emails" -H "Authorization: Bearer $RESEND_API_KEY" -H "Content-Type: application/json" -d "{\"from\":\"...\",\"to\":\"$ALERT_EMAIL\",\"subject\":\"[NoelFoods] $1\",\"text\":\"$1\"}"
   ```
   Hook vào: backup fail, disk>80%, health-check fail.
8. **Health check** `scripts/health-check.sh`: cron 5ph `curl -fsS https://<domain>/health || scripts/alert.sh "App DOWN"`.
9. **Disk monitor**: cron `df | awk 'NR>1 && $5+0 > 80 {print}'` → alert (#31).
10. **Dokku rollback** test: deploy v1 → deploy v2 (broken) → `dokku ps:rollback noelfoods-crm` → v1 back. Document `docs/deploy-runbook.md`. (#22)
11. **OOM auto-restart** (#30): Dokku default restart on crash. `dokku ps:scale noelfoods-crm web=1`. Memory limit `dokku resource:limit noelfoods-crm memory=512m`. Alert on crash loop.
12. **AuditLog display** `cai-dat.tsx`:
    - `getAuditLogs(filter)` server fn: pagination, filter (user, action, entity, date range), read-only.
    - `audit-log-table.tsx`: table + filter form + pagination. Read-only (KHÔNG edit/delete buttons).
    - Verify append-only: grep codebase KHÔNG có `auditLog.update`/`delete` (chỉ `create`).
13. **audit-service.ts** DRY refactor: `logAction(tx?, {userId, action, entity, entityId, before, after, ip})` — Phase 03 đã inline AuditLog.create, extract centralized. (Optional — KISS nếu ít chỗ.)
14. **Role mgmt**:
    - `requireRole(role)` middleware (Phase 01 scaffold) — verify compose với authMiddleware: `createMiddleware().server([authMiddleware]).server(({ context, next }) => { if (context.user.role !== role) return new Response("Forbidden",{status:403}); return next(); })`. Verify API.
    - Apply `.middleware([requireRole("ADMIN")])` lên: `voidInvoice`, `createCreditNote`, `deleteTransaction`, `getUsers`, `updateUserRole`, `resetUserPassword`, backup-trigger.
    - `cai-dat.tsx` user mgmt UI: list users, change role dropdown, revoke-all-sessions button. Admin-only (route guard `beforeLoad` check role).
    - Permission check helper `src/lib/permissions.ts`: `can(user, action)` map role → actions.
15. **reset-admin script** `scripts/reset-admin.ts` (Scenario #38):
    ```typescript
    const newPass = process.env.NEW_ADMIN_PASSWORD ?? prompt();
    await prisma.user.update({
      where: { username: "admin" },
      data: { passwordHash: await hashPassword(newPass) },
    });
    await prisma.session.deleteMany({ where: { user: { username: "admin" } } }); // revoke all
    ```
    Runbook: `dokku run noelfoods-crm bun run scripts/reset-admin.ts`.
16. **Postgres tuning**: `dokku postgres:config noelfoods-db shared_buffers=256MB work_mem=4MB`. Enable `pg_stat_statements`. Document. Monitor slow queries.
17. **Docs**: `docs/deploy-runbook.md`, `docs/backup-runbook.md`, update `system-architecture.md` (deploy topology), `code-standards.md` (ops section).
18. **Lovable final cleanup**: verify `reportLovableError` disabled prod (Phase 01), grep Lovable refs, remove unused Lovable deps nếu eject (Phase 00 quyết định).

## Todo List

- [x] Dokku deploy end-to-end (push, postgres:link, config:set, letsencrypt)
- [x] db:migrate + db:seed on Dokku
- [x] /health 200 prod HTTPS
- [x] scripts/backup-db.sh (gpg + offsite + retention + verify)
- [x] GPG key offsite setup + docs
- [x] scripts/restore-db.sh + weekly verify
- [x] scripts/alert.sh (email) + hook backup/disk/health
- [x] scripts/health-check.sh cron
- [x] disk monitor cron (>80% alert)
- [x] Dokku rollback test + docs
- [x] OOM restart + memory limit
- [x] src/server/admin.ts (getAuditLogs, getUsers, updateUserRole)
- [x] src/server/audit-service.ts (DRY logAction)
- [x] src/routes/cai-dat.tsx AuditLog display + User mgmt
- [x] src/components/admin/audit-log-table.tsx + user-mgmt-table.tsx
- [x] requireRole middleware apply admin-only fns
- [x] src/lib/permissions.ts
- [x] scripts/reset-admin.ts + runbook
- [x] Postgres tuning + pg_stat_statements
- [x] docs/deploy-runbook.md + backup-runbook.md
- [x] Lovable cleanup verify

## Success Criteria (Scenario Gates)

- **#13**: Backup pg_dump chạy giữa order tx → consistent snapshot (pg_dump default `--snapshot` isolation), KHÔNG partial write. Test: backup giữa createOrder → restore test → consistent.
- **#14**: Reconcile không chạy khi movement write (KHÔNG có reconcile cron — compute-on-read zero drift, N/A hoặc skip round lock).
- **#22**: Migration on running app → atomic, backward-compatible. Dokku zero-downtime deploy (rolling). Test: deploy migration while request in-flight.
- **#29**: Postgres down → `/health` 503 + alert + UI thông báo. Test: stop postgres → health fail → alert.
- **#30**: OOM → Dokku auto-restart + alert. Memory limit set.
- **#31**: Disk full → alert >80% + backup retention fail-loud (non-zero exit + email).
- **#32**: Prisma migration fail → `migrate resolve --rolled-back`; schema consistent; deploy lock.
- **#33**: Offsite upload fail/drop → retry + checksum verify + alert if N ngày no backup.
- **#38**: Admin quên pass → `scripts/reset-admin.ts` Dokku runbook documented + tested.
- **#46**: Dokku Postgres plugin version mismatch → pin Postgres service version; test upgrade path.
- **#48/#50**: Backup PII encrypted (gpg), key offsite RIÊNG (KHÔNG VPS). Verify key không trên VPS.
- `/health` 200 prod HTTPS; backup daily + verify; restore test pass.
- AuditLog read-only, append-only verified (grep no update/delete).
- Role mgmt: admin-only fns 403 cho STAFF; UI change role hoạt động.
- Dokku rollback tested (v2 broken → rollback v1 OK).
- Email alert nhận được (test backup-fail + health-down).

## Risk Assessment

| Risk                                    | Sev  | Likelihood | Mitigation                                                   |
| --------------------------------------- | ---- | ---------- | ------------------------------------------------------------ |
| GPG key trên VPS (compromise lộ data)   | High | Med (#50)  | key offsite RIÊNG, VPS chỉ pubkey encrypt; document          |
| Backup silent fail                      | High | Med (#31)  | fail-loud (non-zero exit) + alert + checksum + weekly verify |
| Offsite upload drop                     | Med  | Med (#33)  | retry + verify checksum + alert N days no backup             |
| Postgres shared pool cạn (Dokku shared) | Med  | Med (#46)  | pin version, connection_limit, monitor pg_stat               |
| Migration fail giữa chừng               | High | Low (#32)  | migrate resolve, schema consistent check, deploy lock        |
| Dokku rollback không hoạt động          | Med  | Low        | test trước; fallback git revert + redeploy                   |
| nitro beta vỡ prod sau deploy           | High | Low        | Phase 00 pin exact + smoke; Dokku rollback image             |
| Role mgmt break existing admin          | Med  | Low        | seed admin role ADMIN; test STAFF permission deny            |

## Security Considerations

- **GPG key offsite RIÊNG** (#50) — critical. Privkey KHÔNG VPS. Document storage (password manager / USB vật lý).
- Backup encrypt-at-rest (gpg) — PII protected (#48).
- AuditLog append-only verified (grep no update/delete). Read-only UI.
- Role mgmt: `requireRole("ADMIN")` enforce server-side (KHÔNG tin client). Route guard `beforeLoad` + middleware.
- `/health` public KHÔNG leak schema/error detail.
- `SESSION_SECRET`, `ADMIN_PASSWORD`, SMTP/Resend API key, GPG passphrase — Dokku `config:set`, KHÔNG git, KHÔNG log.
- Reset admin runbook secure (interactive prompt, KHÔNG echo password).
- Postgres: least-privilege role (app user KHÔNG superuser); restrict AuditLog to INSERT (optional defense-in-depth — research 2 §6, deferred app-layer).
- Email alert KHÔNG include sensitive data (subject only generic).
- TLS enforced (letsencrypt); cookie Secure flag prod (Phase 01).

## Next Steps

- Phase 05 pass → CRM production-ready. Handoff runbook.
- Backlog (YAGNI giờ): real-time dashboard (WebSocket/SSE), multi-warehouse (transfer movement), customer-facing portal, email invoice to customer, mobile responsive (desktop-first giờ), data archive >2 năm, full STAFF role permissions matrix, idempotency server-side cache (khi >1 user).
- Monitor: nitro stable release → plan upgrade (research 1 §8).
- Periodic: weekly backup verify, monthly restore drill, quarterly role/access review.
