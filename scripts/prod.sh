#!/bin/bash
# =============================================
# PMP 学习工作站 - 生产启动封装（供 launchd 调用）
# 先构建再启动 next start；exec 让 launchd 直接跟踪 next 进程。
# SITE_PASSWORD 由 launchd plist 的 EnvironmentVariables 或 .env.local 提供。
# =============================================
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$DIR"
export PATH="/Users/zyj/.workbuddy/binaries/node/versions/22.22.2/bin:$PATH"

echo "[pmp-prod] $(date) build start"
npm run build
echo "[pmp-prod] $(date) build done, starting next"
exec npm start
