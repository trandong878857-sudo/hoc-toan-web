#!/usr/bin/env bash
# ==============================================================================
# scripts/rollback_v105_w2.sh — Kịch Bản Rollback Độc Lập Đợt W2 Về Đúng 1cf5f649
# Đặc tính: Bảng auth_rate_limits của Đợt W2 là expand-only (0 sửa cột cũ, 0 migration drizzle/).
# Rollback đọc SHA 40 ký tự tại .v105_w2_rollback_sha hoặc quay về đúng mốc Production 1cf5f649
# (tuyệt đối không quay lùi quá 1cf5f649 về c044e94 hay 7b3ef36c!).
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
if [[ -f "${REPO_DIR}/.v105_w2_rollback_sha" ]]; then
  SAVED_ANCHOR="$(tr -d '[:space:]' < "${REPO_DIR}/.v105_w2_rollback_sha")"
fi
TARGET_REF="${V105_W2_ROLLBACK_COMMIT:-${SAVED_ANCHOR:-1cf5f649}}"
TARGET_SHA="$(git rev-parse "${TARGET_REF}^{commit}")"

echo "=== [Rollback-v10.5-W2 1/3] Đưa mã nguồn Web về đúng mốc nền Production W1 ${TARGET_SHA:0:8} (${TARGET_SHA}) (0 phá hủy app.db!) ==="
git checkout "${TARGET_SHA}"

echo "=== [Rollback-v10.5-W2 2/3] Build lại image nền ${TARGET_SHA:0:8} & khởi chạy lại container hoc-toan-app ==="
PROD_DB="${PROD_DB_PATH:-${REPO_DIR}/app.db}"
if [[ ! -f "${PROD_DB}" && -f "/srv/hoc-toan/app.db" ]]; then
  PROD_DB="/srv/hoc-toan/app.db"
fi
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

echo "=== [Rollback-v10.5-W2 3/3] Xác minh sức khỏe dịch vụ sau Rollback về ${TARGET_SHA:0:8} ==="
if [[ -f "${REPO_DIR}/scripts/smoke_prod_readonly.sh" ]]; then
  bash "${REPO_DIR}/scripts/smoke_prod_readonly.sh" "http://127.0.0.1:3000" "${PROD_DB}"
else
  curl -fsS "http://127.0.0.1:3000/healthz"
fi
echo "=== ĐÃ ROLLBACK ĐỘC LẬP ĐỢT v10.5-W2 VỀ ĐÚNG MỐC PRODUCTION ${TARGET_SHA:0:8} THÀNH CÔNG! ==="
