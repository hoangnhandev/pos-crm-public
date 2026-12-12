#!/usr/bin/env bash
# Restore từ backup. Cần GPG privkey OFFSITE (KHÔNG trên VPS #50) nếu file .gpg.
# Usage: DATABASE_URL=... ./scripts/restore-db.sh <backup.sql.gz[.gpg]>
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL chưa set}"
FILE="${1:?Usage: restore-db.sh <backup.sql.gz[.gpg]>}"
[ -f "$FILE" ] || { echo "File không tồn tại: $FILE" >&2; exit 1; }

echo "⚠️  Sẽ XÓA + khôi phục DB hiện tại từ: $FILE"
echo "    Gõ YES để tiếp tục (RTO ≤1h — NF1):"
read -r CONFIRM
[ "$CONFIRM" = "YES" ] || { echo "Hủy restore."; exit 1; }

case "$FILE" in
  *.gpg) gpg --batch --yes --decrypt "$FILE" | gunzip | psql --quiet "$DATABASE_URL" ;;
  *.gz)  gunzip -c "$FILE" | psql --quiet "$DATABASE_URL" ;;
  *)     psql --quiet "$DATABASE_URL" < "$FILE" ;;
esac

echo "[restore] OK từ $FILE — verify counts khớp checksum/so sánh định kỳ."
