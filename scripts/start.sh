#!/bin/bash
# =============================================
# PMP 学习工作站 - 启动脚本（生产模式）
# 用法:
#   bash scripts/start.sh            临时隧道（*.trycloudflare.com，免登录）
#   bash scripts/start.sh --named    命名隧道（pmp.bbroot.com，需先 setup-tunnel.sh）
# =============================================
PMP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
LOG_FILE="$PMP_DIR/.tunnel.log"
PID_FILE="$PMP_DIR/.tunnel.pid"
CONFIG_FILE="$HOME/.cloudflared/pmp-workstation.yml"
TUNNEL_NAME="pmp-workstation"
DOMAIN="pmp.bbroot.com"
NODE_BIN="/Users/zyj/.workbuddy/binaries/node/versions/22.22.2/bin/npx"

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m'

MODE="quick"
if [ "$1" = "--named" ]; then
    MODE="named"
fi

echo -e "${GREEN}============================================${NC}"
echo -e "${GREEN}  PMP 学习工作站 - 部署启动${NC}"
echo -e "${BLUE}  模式: $(if [ "$MODE" = "named" ]; then echo "命名隧道 → ${DOMAIN}"; else echo "临时隧道（Quick Tunnel）"; fi)${NC}"
echo -e "${GREEN}============================================${NC}"
echo ""

cd "$PMP_DIR"

# 0. 若未构建过，先构建
if [ ! -d "$PMP_DIR/.next" ]; then
    echo -e "${YELLOW}[0/3] 未检测到 .next，先构建...${NC}"
    "$NODE_BIN" next build
fi

# 1. 启动 Next.js 服务
echo -e "${YELLOW}[1/3] 启动 Next.js 服务...${NC}"
if lsof -ti:3000 > /dev/null 2>&1; then
    echo -e "${YELLOW}  ⚠ 端口 3000 已被占用，尝试关闭旧进程...${NC}"
    lsof -ti:3000 | xargs kill -9 2>/dev/null
    sleep 2
fi

nohup "$NODE_BIN" next start -p 3000 > "$LOG_FILE" 2>&1 &
NEXT_PID=$!
echo "  ✓ Next.js 已启动 (PID: $NEXT_PID)"

echo -n "  ⏳ 等待服务就绪"
for i in {1..40}; do
    if curl -s http://localhost:3000 > /dev/null 2>&1; then
        echo ""
        echo -e "  ${GREEN}✓ 服务就绪！${NC}"
        break
    fi
    echo -n "."
    sleep 1
done

# 2. 启动 Cloudflare Tunnel
echo ""
echo -e "${YELLOW}[2/3] 启动 Cloudflare Tunnel...${NC}"
if ! command -v cloudflared &> /dev/null; then
    echo -e "${RED}  ✗ cloudflared 未安装${NC}"
    echo "  macOS: brew install cloudflare/cloudflare/cloudflared"
    kill $NEXT_PID 2>/dev/null
    exit 1
fi

if [ -f "$PID_FILE" ]; then
    OLD_PID=$(cat "$PID_FILE")
    kill $OLD_PID 2>/dev/null
    rm "$PID_FILE"
fi

if [ "$MODE" = "named" ]; then
    if [ ! -f "$HOME/.cloudflared/cert.pem" ]; then
        echo -e "${RED}  ✗ 未登录 Cloudflare${NC}"
        echo "  请先运行: bash scripts/setup-tunnel.sh"
        kill $NEXT_PID 2>/dev/null
        exit 1
    fi
    if [ ! -f "$CONFIG_FILE" ]; then
        echo -e "${RED}  ✗ 隧道配置文件不存在${NC}"
        echo "  请先运行: bash scripts/setup-tunnel.sh"
        kill $NEXT_PID 2>/dev/null
        exit 1
    fi
    nohup cloudflared tunnel --config "$CONFIG_FILE" run "$TUNNEL_NAME" >> "$LOG_FILE" 2>&1 &
    TUNNEL_PID=$!
    echo $TUNNEL_PID > "$PID_FILE"
    echo -e "  ✓ 命名隧道已启动 (PID: $TUNNEL_PID)"
    echo -e "  ✓ 域名: ${GREEN}https://${DOMAIN}${NC}"
else
    nohup cloudflared tunnel --url http://localhost:3000 >> "$LOG_FILE" 2>&1 &
    TUNNEL_PID=$!
    echo $TUNNEL_PID > "$PID_FILE"
    echo "  ✓ Quick Tunnel 已启动 (PID: $TUNNEL_PID)"
    TUNNEL_URL=""
    echo -n "  ⏳ 等待隧道建立"
    for i in {1..20}; do
        TUNNEL_URL=$(grep -o 'https://[a-zA-Z0-9.-]*\.trycloudflare\.com' "$LOG_FILE" 2>/dev/null | tail -1)
        if [ -n "$TUNNEL_URL" ]; then echo ""; break; fi
        echo -n "."
        sleep 2
    done
fi

# 3. 提示
echo ""
echo -e "${GREEN}============================================${NC}"
echo -e "${GREEN}  🎉 PMP 工作站已上线！${NC}"
echo -e "${GREEN}============================================${NC}"
echo ""
echo -e "  本地访问:    ${GREEN}http://localhost:3000${NC}"
if [ "$MODE" = "named" ]; then
    echo -e "  公网访问:    ${GREEN}https://${DOMAIN}${NC}"
elif [ -n "$TUNNEL_URL" ]; then
    echo -e "  公网访问:    ${GREEN}${TUNNEL_URL}${NC}"
fi
echo ""
echo -e "  ${YELLOW}若已设置 SITE_PASSWORD：公网访问需输入密码${NC}"
echo -e "  日志文件:    ${YELLOW}$LOG_FILE${NC}"
echo ""
echo -e "  停止服务:    ${BLUE}bash scripts/stop.sh${NC}"
echo ""
