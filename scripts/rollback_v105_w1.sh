#!/usr/bin/env bash
# ==============================================================================
# scripts/rollback_v105_w1.sh — Kịch Bản Rollback Độc Lập Đợt W1 Về Đúng c044e94
# Đặc tính: Đợt W1 KHÔNG CHẠM DB (0 migration, 0 ghi bảng). Rollback đọc SHA đã lưu
# tại .v105_w1_rollback_sha hoặc quay về đúng mốc Production c044e94 (tuyệt đối không
# quay lùi quá c044e94 về 7b3ef36c!).
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "[!] Hãy chạy bằng quyền root hoặc sudo: sudo bash $0" >&2
  exit 1
fi

cd "${REPO_DIR}"
SAVED_ANCHOR=""
if [[ -f "${REPO_DIR}/.v105_w1_rollback_sha" ]]; then
  SAVED_ANCHOR="$(tr -d '[:space:]' < "${REPO_DIR}/.v105_w1_rollback_sha")"
fi
TARGET_REF="${V105_W1_ROLLBACK_COMMIT:-${SAVED_ANCHOR:-c044e94}}"
TARGET_SHA="$(git rev-parse "${TARGET_REF}^{commit}")"

echo "=== [Rollback-v10.5-W1 1/3] Đưa mã nguồn Web về đúng mốc nền Production ${TARGET_SHA:0:7} (${TARGET_SHA}) (0 chạm app.db!) ==="
git checkout "${TARGET_SHA}"

echo "=== [Rollback-v10.5-W1 2/3] Build lại image nền ${TARGET_SHA:0:7} & khởi chạy lại container hoc-toan-app ==="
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

echo "=== [Rollback-v10.5-W1 3/3] Xác minh sức khỏe dịch vụ sau Rollback về ${TARGET_SHA:0:7} ==="
if [[ -f "${REPO_DIR}/scripts/verify_w3_gate3.sh" ]]; then
  bash "${REPO_DIR}/scripts/verify_w3_gate3.sh"
else
  curl -fsS "http://127.0.0.1:3000/healthz"
fi
echo "=== ĐÃ ROLLBACK ĐỘC LẬP ĐỢT v10.5-W1 VỀ ĐÚNG MỐC PRODUCTION ${TARGET_SHA:0:7} THÀNH CÔNG (0 CHẠM DB)! ==="
