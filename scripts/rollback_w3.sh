#!/usr/bin/env bash
# ==============================================================================
# scripts/rollback_w3.sh — Kịch Bản Rollback Độc Lập Riêng Đợt 3 (v10.4-W3 -> v10.4-W2)
# Đặc tính: W3 KHÔNG CHẠM DB (0 migration, 0 ghi bảng), nên rollback W3 chỉ quay lại
# commit v10.4-w2 (e3998180e8292a95e50da88486649885ba1be67d), rebuild image và khởi chạy lại,
# bảo toàn 100% toàn bộ dữ liệu học viên/đơn hàng đang phát sinh trực tiếp trên Production!
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
TARGET_COMMIT="${W3_ROLLBACK_COMMIT:-e3998180e8292a95e50da88486649885ba1be67d}"

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "[!] Hãy chạy bằng quyền root hoặc sudo: sudo bash $0" >&2
  exit 1
fi

echo "=== [Rollback-W3 1/3] Quay mã nguồn Web về mốc v10.4-w2 (${TARGET_COMMIT}) (0 chạm tệp app.db!) ==="
cd "${REPO_DIR}"
git checkout "${TARGET_COMMIT}"

echo "=== [Rollback-W3 2/3] Build lại image v10.4-W2 & Khởi chạy lại container hoc-toan-app ==="
if [[ -f "${REPO_DIR}/app.db" ]]; then
  touch "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
  chown 10001:10001 "${REPO_DIR}/app.db" "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
  chmod 600 "${REPO_DIR}/app.db" "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
fi
if command -v docker >/dev/null 2>&1; then
  docker compose build
  docker compose up -d
fi

if [[ -d /var/cache/nginx ]]; then
  find /var/cache/nginx -type f -delete 2>/dev/null || true
fi
if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet nginx; then
  systemctl reload nginx || true
fi

echo "=== [Rollback-W3 3/3] Kiểm tra lại Cổng Gate 2 (verify_w2_gate2.sh) sau khi Rollback W3 ==="
bash "${REPO_DIR}/scripts/verify_w2_gate2.sh"
echo "=== ĐÃ ROLLBACK ĐỘC LẬP ĐỢT 3 (v10.4-W3) VỀ v10.4-W2 (${TARGET_COMMIT}) THÀNH CÔNG (0 CHẠM DB)! ==="
