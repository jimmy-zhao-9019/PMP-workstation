#!/bin/bash
# =============================================
# PMP 学习工作站 - 停止脚本
# 关闭 Next.js 与 Cloudflare Tunnel（按端口/pid）
# =============================================
PMP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
PID_FILE="$PMP_DIR/.tunnel.pid"
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo -e "${YELLOW}停止 PMP 工作站...${NC}"

# 关闭隧道
if [ -f "$PID_FILE" ]; then
    PID=$(cat "$PID_FILE")
    kill "$PID" 2>/dev/null && echo "  ✓ 隧道已停止 (PID: $PID)"
    rm -f "$PID_FILE"
fi

# 关闭占用 3000 的进程
if lsof -ti:3000 > /dev/null 2>&1; then
    lsof -ti:3000 | xargs kill -9 2>/dev/null
    echo "  ✓ 端口 3000 已释放"
fi

# 顺手关掉可能残留的 cloudflared（pmp 隧道）
pkill -f "pmp-workstation" 2>/dev/null

echo -e "${GREEN}✓ 已停止${NC}"
