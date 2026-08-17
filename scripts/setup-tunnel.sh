#!/bin/bash
# =============================================
# PMP 学习工作站 - 命名隧道一次性设置
# 仅需运行一次，之后用 bash scripts/start.sh --named
# 复用博客同款 Cloudflare 账号（bbroot.com 已托管在 Cloudflare）
# =============================================
TUNNEL_NAME="pmp-workstation"
DOMAIN="pmp.bbroot.com"
CONFIG_FILE="$HOME/.cloudflared/pmp-workstation.yml"

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${GREEN}============================================${NC}"
echo -e "${GREEN}  PMP 工作站 - 命名隧道一次性设置${NC}"
echo -e "${BLUE}  域名: ${DOMAIN}${NC}"
echo -e "${GREEN}============================================${NC}"
echo ""

# Step 1: 检查 cloudflared
if ! command -v cloudflared &> /dev/null; then
    echo -e "${RED}✗ cloudflared 未安装${NC}"
    echo "  brew install cloudflare/cloudflare/cloudflared"
    exit 1
fi

# Step 2: 登录 Cloudflare（需要浏览器打开；博客已登录则可跳过）
echo -e "${YELLOW}[1/4] 登录 Cloudflare...${NC}"
if [ ! -f "$HOME/.cloudflared/cert.pem" ]; then
    echo "  将打开浏览器，请选择 bbroot.com 所在的 Cloudflare 账号。"
    echo -e "  ${BLUE}注意：bbroot.com 的 DNS 必须托管在 Cloudflare 上${NC}"
    echo ""
    read -p "  按 Enter 继续..."
    cloudflared tunnel login
    if [ $? -ne 0 ]; then
        echo -e "${RED}  ✗ 登录失败${NC}"
        exit 1
    fi
    echo -e "  ${GREEN}✓ 登录成功${NC}"
else
    echo -e "  ${GREEN}✓ 已登录（cert.pem 存在）${NC}"
fi

# Step 3: 创建隧道
echo ""
echo -e "${YELLOW}[2/4] 创建隧道...${NC}"
EXISTING=$(cloudflared tunnel list 2>/dev/null | grep "$TUNNEL_NAME")
if [ -n "$EXISTING" ]; then
    echo -e "  ${GREEN}✓ 隧道已存在${NC}"
    echo "  $EXISTING"
else
    cloudflared tunnel create "$TUNNEL_NAME"
    if [ $? -ne 0 ]; then
        echo -e "${RED}  ✗ 创建隧道失败${NC}"
        exit 1
    fi
    echo -e "  ${GREEN}✓ 隧道创建成功${NC}"
fi

# Step 4: 绑定域名 DNS
echo ""
echo -e "${YELLOW}[3/4] 绑定域名 DNS...${NC}"
echo -e "  将为 ${BLUE}${DOMAIN}${NC} 创建 CNAME 记录指向隧道"
cloudflared tunnel route dns "$TUNNEL_NAME" "$DOMAIN"
if [ $? -ne 0 ]; then
    echo -e "${RED}  ✗ DNS 绑定失败${NC}"
    echo "  请确认 bbroot.com 的 DNS 已托管在 Cloudflare 且你拥有管理权限。"
    exit 1
fi
echo -e "  ${GREEN}✓ DNS 记录已创建${NC}"

# Step 5: 生成配置文件
echo ""
echo -e "${YELLOW}[4/4] 生成配置文件...${NC}"

CRED_FILE="$HOME/.cloudflared/${TUNNEL_NAME}.json"

cat > "$CONFIG_FILE" << EOF
# PMP 学习工作站 - Cloudflare Tunnel 配置
tunnel: ${TUNNEL_NAME}
credentials-file: ${CRED_FILE}

ingress:
  - hostname: ${DOMAIN}
    service: http://localhost:3000
  - service: http_status:404
EOF

echo -e "  ${GREEN}✓ 配置已写入: ${CONFIG_FILE}${NC}"

echo ""
echo -e "${GREEN}============================================${NC}"
echo -e "${GREEN}  ✅ 设置完成！${NC}"
echo -e "${GREEN}============================================${NC}"
echo ""
echo -e "  后续启动: ${BLUE}bash scripts/start.sh --named${NC}"
echo -e "  访问地址: ${GREEN}https://${DOMAIN}${NC}"
echo ""
echo -e "  ${YELLOW}⚠ 注意：上线前请在 .env.local 设置 SITE_PASSWORD 启用访问密码${NC}"
echo -e "  ${YELLOW}⚠ DNS 生效可能需要几分钟${NC}"
echo ""
