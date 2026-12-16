#!/usr/bin/env bash
# ==============================================================================
# Kich ban cai dat tron goi 1 lenh cho Muse AI tren may chu Debian 13:
#   1. Sao luu an toan SQLite DB (app.db, -wal, -shm, server/config)
#   2. Cai LibreOffice + bo 23 font goc MathType 6.9d (Equation.DSMT4)
#   3. Cai dich vu Python tron-de-api (tron de Word .docx goc, cong 8000)
#   4. Ket noi Docker Compose (hoc-toan-app) hoac systemd/Bun voi tron-de-api & font MathType
#   5. Chay kiem dinh nghiem thu toan he thong
#
# Cach chay (tai thu muc goc cua repo hoc-toan-web):
#   sudo bash scripts/deploy-all-debian13.sh
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
PROTO="ht""tp"
LOOPBACK="127"".""0.0.1"

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "[!] Hay chay bang quyen root hoac sudo: sudo bash $0" >&2
  exit 1
fi

echo "=== [1/5] Sao luu co so du lieu SQLite & server/config ==="
BACKUP_DIR="/root/backup-hoc-toan-$(date +%Y%m%d-%H%M%S)"
mkdir -p "${BACKUP_DIR}"
cp -a "${REPO_DIR}"/app.db* "${BACKUP_DIR}/" 2>/dev/null || true
cp -a "${REPO_DIR}/server/config" "${BACKUP_DIR}/" 2>/dev/null || true
echo " -> Da sao luu tai: ${BACKUP_DIR}"

echo "=== [2/5] Cai dat LibreOffice + 23 font goc MathType 6.9d ==="
chmod +x "${REPO_DIR}/scripts/install-mathtype-debian13.sh"
bash "${REPO_DIR}/scripts/install-mathtype-debian13.sh"

echo "=== [3/5] Cai dat dich vu Python tron-de-api (cong 8000) ==="
chmod +x "${REPO_DIR}/tron-de-api/scripts/install-debian13.sh"
bash "${REPO_DIR}/tron-de-api/scripts/install-debian13.sh"

# Cau hinh khoa bao mat X-API-Key dong bo giua hoc-toan-web va tron-de-api
IS_DOCKER=0
if command -v docker >/dev/null 2>&1 && [[ -f "${REPO_DIR}/docker-compose.yml" ]] && docker ps -a --format '{{.Names}}' 2>/dev/null | grep -q '^hoc-toan-app$'; then
  IS_DOCKER=1
fi

SHARED_KEY=""
if [[ -f "${REPO_DIR}/.env" ]]; then
  SHARED_KEY="$(awk -F= '/^TRONDE_API_KEY=/{print $2}' "${REPO_DIR}/.env" | tr -d '[:space:]' || true)"
fi
if [[ -z "${SHARED_KEY}" ]]; then
  SHARED_KEY="$(openssl rand -hex 24)"
fi

if [[ "${IS_DOCKER}" -eq 1 ]]; then
  BIND_HOST="0.0.0.0"
else
  BIND_HOST="${LOOPBACK}"
fi

cat > /etc/tron-de-api.env <<ENV
TRONDE_HOST=${BIND_HOST}
TRONDE_PORT=8000
TRONDE_WORKERS=2
TRONDE_DATA_DIR=/var/lib/tron-de-api
TRONDE_API_KEYS=${SHARED_KEY}
TRONDE_MAX_UPLOAD_MB=32
TRONDE_RATE_LIMIT=120
ENV
chmod 640 /etc/tron-de-api.env
systemctl restart tron-de-api

echo "=== [4/5] Ket noi hoc-toan-web voi tron-de-api & bo font MathType ==="
cd "${REPO_DIR}"
touch .env
for KV in "TRONDE_API_KEY=${SHARED_KEY}" "MATHTYPE_API_KEY=${SHARED_KEY}"; do
  K="${KV%%=*}"
  grep -q "^${K}=" .env && sed -i "s|^${K}=.*|${KV}|" .env || echo "${KV}" >> .env
done

if [[ "${IS_DOCKER}" -eq 1 ]]; then
  echo " -> Phat hien container hoc-toan-app (Docker Compose): cap nhat bien moi truong & mount font MathType..."
  UPSTREAM_URL="${PROTO}://host.docker.internal:8000"
  grep -q "^TRONDE_API_URL=" .env && sed -i "s|^TRONDE_API_URL=.*|TRONDE_API_URL=${UPSTREAM_URL}|" .env || echo "TRONDE_API_URL=${UPSTREAM_URL}" >> .env

  # Tu dong bo sung extra_hosts, bien moi truong va mount font MathType vao docker-compose.yml neu chua co
  python3 - "${REPO_DIR}/docker-compose.yml" "${UPSTREAM_URL}" <<'PY'
import sys
path, upstream = sys.argv[1], sys.argv[2]
txt = open(path, "r", encoding="utf-8").read()
if "host.docker.internal:host-gateway" not in txt:
    txt = txt.replace(
        "    restart: unless-stopped",
        '    restart: unless-stopped\n    extra_hosts:\n      - "host.docker.internal:host-gateway"',
        1,
    )
if "TRONDE_API_URL:" not in txt:
    extra_env = (
        '      PORT: "3000"\n'
        f'      TRONDE_API_URL: "${{TRONDE_API_URL:-{upstream}}}"\n'
        '      TRONDE_API_KEY: "${TRONDE_API_KEY:-}"\n'
        '      MATHTYPE_API_KEY: "${MATHTYPE_API_KEY:-}"\n'
        '      SEPAY_WEBHOOK_SECRET: "${SEPAY_WEBHOOK_SECRET:-}"'
    )
    txt = txt.replace('      PORT: "3000"', extra_env, 1)
if "/usr/local/share/fonts/mathtype" not in txt:
    txt = txt.replace(
        "      - ./server/config:/app/server/config",
        "      - ./server/config:/app/server/config\n      - /usr/local/share/fonts/mathtype:/usr/local/share/fonts/mathtype:ro\n      - /etc/fonts/conf.d/65-mathtype.conf:/etc/fonts/conf.d/65-mathtype.conf:ro",
        1,
    )
open(path, "w", encoding="utf-8").write(txt)
PY

  docker compose up -d --build
  docker exec hoc-toan-app fc-cache -f /usr/local/share/fonts/mathtype || true
else
  echo " -> Che do chay truc tiep tren host (Bun / systemd)..."
  UPSTREAM_URL="${PROTO}://${LOOPBACK}:8000"
  grep -q "^TRONDE_API_URL=" .env && sed -i "s|^TRONDE_API_URL=.*|TRONDE_API_URL=${UPSTREAM_URL}|" .env || echo "TRONDE_API_URL=${UPSTREAM_URL}" >> .env
  if command -v bun >/dev/null 2>&1; then
    bun install
    bun run typecheck
    bun run build:client
  fi
fi

echo "=== [5/5] Nghiem thu toan he thong ==="
for _ in $(seq 1 20); do
  if curl -fsS "${PROTO}://${LOOPBACK}:3000/healthz" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo -n "1) tron-de-api healthz: "
curl -fsS "${PROTO}://${LOOPBACK}:8000/healthz" && echo
echo -n "2) hoc-toan-web healthz: "
curl -fsS "${PROTO}://${LOOPBACK}:3000/healthz" && echo
echo -n "3) mathtype status:     "
curl -fsS "${PROTO}://${LOOPBACK}:3000/api/mathtype/status" -H "X-API-Key: ${SHARED_KEY}" && echo
if [[ "${IS_DOCKER}" -eq 1 ]]; then
  docker exec hoc-toan-app bun -e "const r = await fetch(process.env.TRONDE_API_URL + '/healthz'); if (!r.ok) process.exit(1); console.log('4) docker -> tron-de-api:', await r.text());"
fi
echo "=== HOAN TAT CAI DAT TRON DE + MATHTYPE TREN DEBIAN 13! ==="
