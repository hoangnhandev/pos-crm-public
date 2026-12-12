#!/usr/bin/env bash
# NoelFoods CRM — daily backup: pg_dump → gzip → GPG encrypt → offsite (rclone) + verify + alert.
# Usage: DATABASE_URL=... BACKUP_GPG_RECIPIENT=<gpg-id> ./scripts/backup-db.sh
# Cron: 0 2 * * * cd /app && ./scripts/backup-db.sh >> logs/backup.log 2>&1
# Security (#50): GPG privkey OFFSITE riêng (KHÔNG trên VPS). VPS chỉ giữ pubkey (encrypt-only).
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL chưa set}"
BACKUP_DIR="${BACKUP_DIR:-backups}"
OFFSITE="${OFFSITE_DEST:-offsite:noelfoods-backup}"
LOCAL_RETAIN_DAYS="${LOCAL_RETAIN_DAYS:-7}"
OFFSITE_RETAIN_DAYS="${OFFSITE_RETAIN_DAYS:-30}"
ALERT="$(dirname "$0")/alert.sh"
ENCRYPTED=0

mkdir -p "$BACKUP_DIR"
TS="$(date -u +%Y%m%dT%H%M%SZ)"

fail() {
  echo "[backup] FAIL: $*" >&2
  [ -x "$ALERT" ] && "$ALERT" "Backup FAIL: $*" || true
  exit 1
}

# 1. pg_dump (consistent snapshot #13) → gzip → (tuỳ chọn) GPG encrypt.
if [ -n "${BACKUP_GPG_RECIPIENT:-}" ]; then
  OUT="$BACKUP_DIR/nf-$TS.sql.gz.gpg"
  ENCRYPTED=1
  pg_dump --no-owner --no-privileges "$DATABASE_URL" | gzip | \
    gpg --batch --yes --trust-model always --encrypt --recipient "$BACKUP_GPG_RECIPIENT" > "$OUT" \
    || fail "pg_dump/gpg"
else
  OUT="$BACKUP_DIR/nf-$TS.sql.gz"
  pg_dump --no-owner --no-privileges "$DATABASE_URL" | gzip > "$OUT" || fail "pg_dump"
  echo "[backup] WARN: BACKUP_GPG_RECIPIENT chưa set — KHÔNG mã hóa (PII lộ nếu lộ file)" >&2
fi

# 2. Verify non-empty + checksum. gunzip-test chỉ khi chưa encrypt.
test -s "$OUT" || fail "backup rỗng"
sha256sum "$OUT" > "$OUT.sha256"
[ "$ENCRYPTED" -eq 0 ] && { gunzip -t "$OUT" || fail "gunzip -t fail"; }

# 3. Offsite upload (rclone) — fail-loud (#31/#33).
if command -v rclone >/dev/null 2>&1; then
  rclone copyto "$OUT" "$OFFSITE/$(basename "$OUT")" || fail "rclone upload"
  rclone copyto "$OUT.sha256" "$OFFSITE/$(basename "$OUT.sha256")" || fail "rclone checksum upload"
  echo "[backup] offsite OK → $OFFSITE"
else
  echo "[backup] WARN: rclone chưa cài — skip offsite (cần cấu hình)" >&2
fi

# 4. Retention (local + offsite).
find "$BACKUP_DIR" -name "nf-*.sql.gz*" -mtime +"$LOCAL_RETAIN_DAYS" -delete 2>/dev/null || true
command -v rclone >/dev/null 2>&1 && \
  rclone delete --min-age "${OFFSITE_RETAIN_DAYS}d" "$OFFSITE/" 2>/dev/null || true

echo "[backup] OK: $OUT ($(du -h "$OUT" | cut -f1))"
