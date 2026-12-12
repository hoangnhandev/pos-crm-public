#!/usr/bin/env bash
# Cron probe /health → alert nếu app down (#29).
# Usage: HEALTH_URL=https://noelfoods.example/health ./scripts/health-check.sh
# Cron: */5 * * * * HEALTH_URL=... ./scripts/health-check.sh
set -euo pipefail
: "${HEALTH_URL:?HEALTH_URL chưa set (vd https://noelfoods.example/health)}"
ALERT="$(dirname "$0")/alert.sh"

if curl -fsS --max-time 10 "$HEALTH_URL" >/dev/null; then
  echo "[health] OK"
else
  [ -x "$ALERT" ] && "$ALERT" "App DOWN — /health không phản hồi" || true
  exit 1
fi
