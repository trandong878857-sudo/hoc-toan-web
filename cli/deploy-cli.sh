#!/bin/bash
# Deploy CLI `ht` lên debian-2 (chạy từ VM của Baxter, nơi SSH Tailscale chạy được).
#   bash ~/workspace/standalone-hoc-toan/cli/deploy-cli.sh
# Không đụng code app, không recreate container, không chạm app.db.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
HOST="lap@100.100.89.76"
SSH_OPTS=(-i /home/hatch/.ssh/id_ed25519 -o IdentitiesOnly=yes -o UserKnownHostsFile=/home/hatch/.ssh/known_hosts -o ProxyCommand="$HOME/.ssh/ssh-proxy.sh %h %p")
RSYNC_SSH="ssh -i /home/hatch/.ssh/id_ed25519 -o IdentitiesOnly=yes -o UserKnownHostsFile=/home/hatch/.ssh/known_hosts -o 'ProxyCommand=/home/hatch/.ssh/ssh-proxy.sh %h %p'"

echo "== 1. Copy cli/ lên debian-2:/home/lap/ht-cli/ =="
rsync -az --delete -e "$RSYNC_SSH" "$REPO_DIR/cli/" "$HOST:/home/lap/ht-cli/"

echo "== 2. Tạo lệnh ht + kiểm tra =="
ssh "${SSH_OPTS[@]}" "$HOST" bash -s <<'EOF'
set -euo pipefail
mkdir -p ~/bin
chmod +x ~/ht-cli/ht.mjs
ln -sf ~/ht-cli/ht.mjs ~/bin/ht
# LƯU Ý 02/12: /usr/bin/ht đã có sẵn (lệnh tex4ht của TeX Live) nên `ht` chỉ
# đúng khi ~/bin đứng TRƯỚC /usr/bin trong PATH. ~/.profile đã có, nhưng
# terminal desktop chạy bash non-login chỉ đọc ~/.bashrc — thêm vào đó nữa.
grep -qxF 'export PATH="$HOME/bin:$PATH"' ~/.bashrc || echo 'export PATH="$HOME/bin:$PATH"' >> ~/.bashrc
export PATH="$HOME/bin:$PATH"
if [ "$(command -v ht)" = "$HOME/bin/ht" ]; then
  echo "OK: lệnh 'ht' đã chạy được: $(command -v ht)"
else
  echo "LỖI: 'ht' đang trỏ tới $(command -v ht), không phải ~/bin/ht — kiểm tra PATH."
  exit 1
fi
echo "--- node/bun ---"
command -v node >/dev/null && node --version || echo "không có node"
command -v bun >/dev/null && bun --version || echo "không có bun"
echo "--- smoke test: ht --help ---"
ht --help | head -5
echo "--- smoke test: healthz + liet-ke-de ---"
curl -sf http://localhost:3000/healthz; echo
ht liet-ke-de | head -12
EOF

echo "== Xong. Trên debian-2 chạy: ht dang-nhap  (gõ mật khẩu owner 1 lần) =="
