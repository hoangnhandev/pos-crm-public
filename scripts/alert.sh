#!/usr/bin/env bash
# Email alert (Resend API). Hook cho backup fail / disk >80% / app down.
# Env: RESEND_API_KEY, ALERT_EMAIL, ALERT_FROM (optional).
# Không include dữ liệu nhạy trong subject (generic only).
set -euo pipefail
MSG="${1:-NoelFoods alert}"

if [ -z "${RESEND_API_KEY:-}" ] || [ -z "${ALERT_EMAIL:-}" ]; then
  echo "[alert] RESEND_API_KEY/ALERT_EMAIL chưa set — skip email ($MSG)" >&2
  exit 0
fi

FROM="${ALERT_FROM:-NoelFoods CRM <alerts@noelfoods.local>}"
if curl -fsS -X POST "https://api.resend.com/emails" \
  -H "Authorization: Bearer $RESEND_API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"from\":\"$FROM\",\"to\":\"$ALERT_EMAIL\",\"subject\":\"[NoelFoods] $MSG\",\"text\":\"$MSG\"}"; then
  echo "[alert] sent: $MSG"
else
  echo "[alert] FAILED gửi: $MSG" >&2
  exit 1
fi
