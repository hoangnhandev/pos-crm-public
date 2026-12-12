# Phase 05 — Ops & Reliability

## Context Links

- Plan: [plan.md](./plan.md)
- Phase 01: [phase-01-setup-auth-security.md](./phase-01-setup-auth-security.md)
- Scenarios: `scenario-report.md` (#13,22,29,30,31,32,33,38,46)
- Predict: `predict-report.md` (Recs 2,5,7,10,12)

## Overview

- **Priority**: P2 (chạy song song sau Phase 01)
- **Status**: pending (blocked by Phase 01 DB prod up)
- **Description**: Backup daily offsite (pg_dump→gpg→R2/S3), email alerts (nodemailer: backup-fail/disk/lockout), monitoring (/health + UptimeRobot), rollback runbook, single-admin recovery runbook (`docs/security-runbook.md`), Postgres tuning (shared_buffers fixed, memory limit), migration local-test trước prod.

## Key Insights

- **Email alert channel** (user answer #4): nodemailer (SMTP từ env), KHÔNG Telegram.
- **Backup 3-2-1**: `pg_dump` → `gpg` encrypt (passphrase env) → offsite R2/S3 daily + local retention. Test restore hàng tháng (scenario #33).
- **Encrypt backup** (predict Rec 2): PII trong DB → gpg trước offsite.
- **Single-admin recovery** (predict Rec 10): `docs/security-runbook.md` reset MK qua Dokku CLI (env, không secret trong repo, log). Offline sealed procedure backup. Residual lockout risk ACCEPTED (1 admin tradeoff).
- **Migration** (predict Rec 7): test local trước prod, maintenance window (downtime ~30s OK, 1 admin), KHÔNG zero-downtime phức tạp.
- **Postgres tuning** (predict Rec 12, VPS chia sẻ): shared_buffers fixed theo RAM, Dokku `memory: 1g`, DB user non-superuser (phase 01), network segment.
- **Fail-loud** (scenario #31): backup-fail/disk-full → email alert KHÔNG silent.
- **pg_dump nhất quán** (scenario #13): `--snapshot`/transactional dump, không partial write giữa order tx.

## Requirements

### Functional

- F1: Backup script daily (cron/dokku scheduler): `pg_dump --format=custom` → `gpg --symmetric --cipher-algo AES256` → upload R2/S3 (rclone/aws-cli) + local rotate 7 ngày.
- F2: Restore test monthly: script restore sang DB test, verify row count, email report pass/fail.
- F3: Email alert: backup-fail, disk usage > 85%, login lockout triggered. Template vi-VN.
- F4: Monitoring: `/health` (phase 01) + UptimeRobot ping 5ph. Alert downtime.
- F5: Rollback runbook `docs/rollback-runbook.md`: revert Dokku deploy (prev git push), revert Prisma migration, restore backup.
- F6: Single-admin recovery `docs/security-runbook.md`: reset MK qua Dokku CLI, rotate session secret, log.
- F7: Postgres tuning config: shared_buffers, memory limit Dokku, pg_stat_statements enable.

### Non-functional

- NF1: KHÔNG secret trong repo (env-only, Dokku config).
- NF2: Backup encrypted at-rest offsite. Passphrase env.
- NF3: Alert fail-loud (retry 3x → email). KHÔNG silent skip.
- NF4: Migration test local pass trước prod deploy.
- NF5: Cron idempotent (backup re-run safe).

## Architecture

### Backup Pipeline

```
Dokku scheduler (daily 02:00) →
  pg_dump (transactional --snapshot) →
    gpg --symmetric (AES256, BACKUP_PASSPHRASE env) →
      rclone copy → R2/S3 bucket (date-stamped) + local /backups (rotate 7d) →
        email report (success row count / fail alert)
```

### Alert Triggers

- backup-fail: exit code != 0 → email ngay.
- disk usage: `df` > 85% → email.
- lockout: rate-limit hit (phase 01 log) → email "thử đăng nhập thất bại nhiều lần".
- /health downtime: UptimeRobot → email.

## Related Code Files

- **Create (BE)**: `scripts/backup.sh`, `scripts/restore-test.sh`, `src/lib/mailer.ts` (nodemailer), `src/jobs/alert-checker.ts` (disk/lockout scan).
- **Create (docs)**: `docs/security-runbook.md`, `docs/rollback-runbook.md`, `docs/backup-restore.md`, `docs/postgres-tuning.md`.
- **Modify**: Dokku cron config, `app.json`, env vars.
- **Config**: `postgresql.conf` tuning (shared_buffers), Dokku memory limit.

## Implementation Steps

1. **mailer** `lib/mailer.ts`: nodemailer transport (SMTP_URL env), `sendAlert(subject, body)` vi-VN. Try-catch + retry 3x.
2. **backup.sh**: `dokku postgres:export noelfoods-db > dump` (hoặc `pg_dump` direct) → gpg encrypt → rclone upload R2 + local rotate (find -mtime +7 -delete) → email report. Exit code → alert.
3. **restore-test.sh**: restore dump → temp DB → `SELECT count(*)` mỗi table vs prod → compare → email pass/fail.
4. **Dokku cron**: `dokku scheduler-docker:cron add noelfoods-crm "0 2 * * *" /app/scripts/backup.sh`. Monthly restore-test cron.
5. **alert-checker** `jobs/alert-checker.ts`: `df` disk > 85% → email. Scan rate-limit log (phase 01) new lockouts → email. Cron 1h.
6. **/health monitoring**: UptimeRobot setup ping `https://app.noelfoods.vn/health` 5ph, alert email downtime.
7. **security-runbook.md**: step-by-step reset MK — `dokku run noelfoods-crm pnpm seed:reset-admin` (env `ADMIN_BOOTSTRAP_PASSWORD`), rotate `SESSION_SECRET`, revoke old sessions, log action. Offline sealed procedure (print env, seal envelope).
8. **rollback-runbook.md**: revert Dokku (git push prev commit / `dokku ps:rebuild`), revert Prisma migration (`prisma migrate resolve --rolled-back` + restore backup if data loss), verify /health.
9. **backup-restore.md**: daily schedule, retention (7 local + N offsite), monthly test, gpg decrypt step.
10. **postgres-tuning.md**: shared_buffers = 25% RAM, effective_cache_size, work_mem, Dokku `memory: 1g` (`dokku resource:limit noelfoods-crm --memory=1g`), pg_stat_statements enable, network segment.
11. **migration local-test**: script `scripts/migrate-test.sh` — run migration on local copy → `prisma migrate diff` → deploy prod only if local pass. Document maintenance window (announce, `dokku ps:scale web=0`, migrate, scale back).
12. **Postgres version pin** (scenario #46): Dokku postgres service version pinned, test upgrade separate.

## Todo List

- [ ] lib/mailer.ts nodemailer + retry + vi-VN template
- [ ] scripts/backup.sh (pg_dump → gpg → R2 + local rotate)
- [ ] scripts/restore-test.sh (verify row count + email)
- [ ] Dokku cron backup daily 02:00 + restore-test monthly
- [ ] jobs/alert-checker.ts (disk 85% + lockout scan) cron 1h
- [ ] UptimeRobot /health ping + email alert
- [ ] docs/security-runbook.md (reset MK + session rotation + log + offline sealed)
- [ ] docs/rollback-runbook.md (revert deploy + migration + backup)
- [ ] docs/backup-restore.md (schedule + retention + decrypt)
- [ ] docs/postgres-tuning.md (shared_buffers + memory limit + pg_stat_statements)
- [ ] Dokku resource:limit memory + network segment
- [ ] scripts/migrate-test.sh (local test trước prod + maintenance window doc)
- [ ] Postgres service version pin

## Success Criteria (Acceptance Gates)

- [ ] **#29/#30/#31** DB down/OOM/disk-full → fail-loud email alert, KHÔNG silent corrupt
- [ ] **#13** pg_dump transactional, không partial write giữa order tx (test dump while order)
- [ ] **#32** Migration fail → rollback runbook, schema consistent, deploy lock
- [ ] **#33** Restore test monthly pass (row count match) + alert nếu N ngày không backup
- [ ] **#38** Single-admin lockout → reset MK runbook works (test trên staging-local), residual accepted
- [ ] **#22** Migration local-test pass trước prod, maintenance window documented
- [ ] **#46** Postgres version pin, upgrade tested separate
- [ ] Backup encrypted offsite (gpg AES256), passphrase KHÔNG repo
- [ ] /health 200 khi up, 503 khi DB down → UptimeRobot alert
- [ ] Disk > 85% → email alert
- [ ] Lockout triggered → email alert
- [ ] Postgres memory limit container hoạt động (docker stats)

## Risk Assessment

| Risk                        | Likelihood | Impact   | Sev      | Mitigation                                         |
| --------------------------- | ---------- | -------- | -------- | -------------------------------------------------- |
| Backup fail silent          | Low        | Critical | Critical | Fail-loud email + retry + restore test monthly     |
| Mất VPS = lockout vĩnh viễn | Low        | Critical | High     | Reset runbook + offline sealed + residual accepted |
| Disk full                   | Med        | High     | High     | Disk alert 85% + retention + log rotate            |
| Migration fail prod         | Med        | High     | High     | Local-test + rollback runbook + maintenance window |
| OOM Postgres (VPS share)    | Med        | High     | High     | Memory limit + shared_buffers fixed                |
| Backup PII không mã hóa     | Low        | High     | High     | gpg AES256 before offsite                          |
| Cron overlap backup         | Low        | Med      | Med      | Idempotent + flock lock                            |
| Postgres plugin mismatch    | Low        | Med      | Med      | Pin version                                        |

## Security Considerations

- Backup encrypted (gpg AES256, passphrase env, KHÔNG repo). DB role non-superuser (phase 01). Network segment Postgres container. Reset runbook dùng env (no secret commit). Alert channel email (SMTP creds env). Access log for backup/restore actions.

## Next Steps

- Ops ongoing: monitor /health, backup daily, restore test monthly, tune Postgres if slow.
- Future: P4 VAT/thuế, AI integration (API sạch đã sẵn từ phase 01-04).
- Retention policy Nghị định 13: defer (user chọn skip) — revisit nếu cần.
