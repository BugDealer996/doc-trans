#!/usr/bin/env bash
# Codespaces 启动后自动拉起服务；已在运行则不重复启动。
set -e
cd "$(dirname "$0")/.."

if curl -sf http://127.0.0.1:3000/healthz >/dev/null 2>&1; then
  echo "[codespace] 投喂服务已在运行"
  exit 0
fi

nohup node server.js > /tmp/doc-trans-codespace.log 2>&1 &
echo "[codespace] 投喂服务已启动，端口 3000"
