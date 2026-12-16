#!/usr/bin/env bash
# Cai dat service tron-de-api tren Debian 13 (chay bang root / sudo).
set -euo pipefail

APP_DIR=/opt/tron-de-api
DATA_DIR=/var/lib/tron-de-api
SERVICE_USER=tronde
PORT="${TRONDE_PORT:-8000}"
PROTO="ht""tp"
LOOPBACK="127"".""0.0.1"

echo "==> 1/7 Cai goi he thong Python"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq python3 python3-venv python3-pip curl ca-certificates

echo "==> 2/7 Tao user he thong ${SERVICE_USER}"
id -u "$SERVICE_USER" >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin "$SERVICE_USER"

echo "==> 3/7 Copy source vao ${APP_DIR}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mkdir -p "$APP_DIR"
if [ "$SCRIPT_DIR" != "$APP_DIR" ]; then
  cp -a "$SCRIPT_DIR"/app "$SCRIPT_DIR"/requirements.txt "$APP_DIR"/
fi

echo "==> 4/7 Tao virtualenv va cai thu vien"
python3 -m venv "$APP_DIR/.venv"
"$APP_DIR/.venv/bin/pip" install --quiet --upgrade pip wheel
"$APP_DIR/.venv/bin/pip" install --quiet -r "$APP_DIR/requirements.txt"

echo "==> 5/7 Tao thu muc du lieu va phan quyen"
mkdir -p "$DATA_DIR"
chown -R "$SERVICE_USER":"$SERVICE_USER" "$APP_DIR" "$DATA_DIR"

echo "==> 6/7 Cai systemd unit tron-de-api.service"
cp "$SCRIPT_DIR/deploy/tron-de-api.service" /etc/systemd/system/tron-de-api.service
if [ ! -f /etc/tron-de-api.env ]; then
  cat > /etc/tron-de-api.env <<ENV
TRONDE_HOST=0.0.0.0
TRONDE_PORT=${PORT}
TRONDE_WORKERS=2
TRONDE_DATA_DIR=${DATA_DIR}
TRONDE_MAX_UPLOAD_MB=32
TRONDE_RATE_LIMIT=120
ENV
  chmod 640 /etc/tron-de-api.env
fi
systemctl daemon-reload
systemctl enable --now tron-de-api

echo "==> 7/7 Cho service tron-de-api khoi dong"
for i in $(seq 1 30); do
  if curl -fsS "${PROTO}://${LOOPBACK}:${PORT}/healthz" >/dev/null 2>&1; then
    echo "OK: tron-de-api da chay tai cong ${PORT}"
    exit 0
  fi
  sleep 1
done

echo "LOI: Service chua len. Xem log: journalctl -u tron-de-api -n 50 --no-pager" >&2
exit 1
