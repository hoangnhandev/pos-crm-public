# Backup & Restore Runbook — NoelFoods CRM

RPO ≤24h (daily), RTO ≤1h (restore + redeploy). Backup mã hóa GPG, key offsite RIÊNG.

## 1. GPG key — offsite, KHÔNG trên VPS (#50)

Trên máy local (KHÔNG VPS):

```bash
gpg --full-generate-key          # RSA 4096, "NoelFoods Backup"
gpg --armor --export <key-id> > noelfoods-backup-pub.asc      # gửi lên VPS (encrypt-only)
# privkey GIỮ password manager / USB vật lý. KHÔNG upload VPS.
```

Trên VPS: `gpg --import noelfoods-backup-pub.asc`; `dokku config:set noelfoods-crm BACKUP_GPG_RECIPIENT=<key-id>`.

## 2. Backup hằng ngày (cron / Dokku scheduler)

```bash
# 0 2 * * * cd /app && ./scripts/backup-db.sh >> logs/backup.log 2>&1
DATABASE_URL=... BACKUP_GPG_RECIPIENT=<id> OFFSITE_DEST=offsite:noelfoods-backup ./scripts/backup-db.sh
```

Luồng: `pg_dump` (consistent snapshot #13) → `gzip` → `gpg --encrypt` → `sha256` → `rclone copy` offsite (R2/S3). Retention: local 7 ngày, offsite 30 ngày. Fail-loud: rỗng/gzip-fail/upload-fail → exit ≠0 + `alert.sh`.

> PII (phone, address khách #48) được mã hóa at-rest (gpg). Nếu `BACKUP_GPG_RECIPIENT` thiếu → backup KHÔNG mã hóa (WARN).

## 3. Offsite (rclone) — cấu hình 1 lần

```bash
rclone config   # tạo remote "offsite" (R2/S3/B2)
```

Verify: `rclone ls offsite:noelfoods-backup/`.

## 4. Restore (RTO ≤1h)

Cần privkey offsite ( KHÔNG trên VPS). Trên máy có privkey:

```bash
DATABASE_URL=<target-db> ./scripts/restore-db.sh backups/nf-<ts>.sql.gz.gpg
# confirm YES → gpg --decrypt | gunzip | psql
```

Dry-run (verify không ghi): thay `psql` bằng `psql --dry-run` hoặc restore vào DB test rồi so checksum.

## 5. Verify định kỳ (hằng tuần)

- `rclone ls offsite:` có backup trong 24h qua? Nếu thiếu N ngày → alert (#33).
- Test restore: decrypt bản mới nhất → `psql` vào DB test → count bảng khớp prod → checksum `.sha256`.
- Drill restore đầy đủ hàng tháng (RTO thực tế).

## 6. Alert

`scripts/alert.sh "<msg>"` (Resend API) — hook: backup fail, disk >80%, app down.

```bash
# Disk monitor (cron hằng giờ): >80% → alert (#31)
*/60 * * * * df -P / | awk 'NR>1 && $5+0 > 80 {system("./scripts/alert.sh \"Disk >80%\"")}'
# Health (cron 5ph): #29
*/5 * * * * HEALTH_URL=https://<domain>/health ./scripts/health-check.sh
```

## 7. Lovable cleanup

Prod: `reportLovableError` disabled (Phase 01), grep Lovable refs, bỏ dep Lovable không dùng (Phase 00 quyết eject).
