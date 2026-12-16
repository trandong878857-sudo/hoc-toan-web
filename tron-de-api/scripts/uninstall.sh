#!/usr/bin/env bash
# Gỡ service (giữ lại dữ liệu nếu muốn)
set -euo pipefail
systemctl disable --now tron-de-api 2>/dev/null || true
rm -f /etc/systemd/system/tron-de-api.service
systemctl daemon-reload
rm -rf /opt/tron-de-api
echo "Đã gỡ. Dữ liệu job vẫn còn ở /var/lib/tron-de-api (xoá bằng: rm -rf /var/lib/tron-de-api)"
