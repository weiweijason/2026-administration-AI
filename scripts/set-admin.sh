#!/usr/bin/env bash
# 設定 / 重設 2026 行政 AI 應用競賽 管理後台帳號密碼（在部署主機上執行）。
#
#   ./scripts/set-admin.sh            # 互動輸入帳號與密碼（密碼不回顯）
#   ./scripts/set-admin.sh admin      # 指定帳號，互動輸入密碼
#
# 密碼只以 PBKDF2 雜湊存於 ./data/admin_auth.json（權限 600、已 gitignore），
# 不會出現在指令列、shell history、.env 或 docker-compose.yml。
set -euo pipefail
cd "$(dirname "$0")/.."

SERVICE="${ADMINAI_SERVICE:-admin-ai}"
ARGS=(python -m app.manage set-admin)
if [ "${1:-}" != "" ]; then
  ARGS+=(--username "$1")
fi

if [ -z "$(docker compose ps -q "$SERVICE" 2>/dev/null)" ]; then
  echo "容器 $SERVICE 未啟動，請先執行：docker compose up -d --build" >&2
  exit 1
fi

docker compose exec -it -u appuser "$SERVICE" "${ARGS[@]}"
