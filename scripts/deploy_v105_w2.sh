#!/usr/bin/env bash
# ==============================================================================
# scripts/deploy_v105_w2.sh — Triển Khai Độc Lập Đợt W2 Neo Đúng Production 1cf5f649
# Phạm vi: P0-12..P0-29 + PERF-W2 (0 migration drizzle/, bảng auth_rate_limits expand-only)
# Neo nền mặc định: 1cf5f649 (Production sau Đợt W1; lưu SHA 40 ký tự vào .v105_w2_rollback_sha)
# ==============================================================================
set -euo pipefail

export PATH="$HOME/.bun/bin:$PATH"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
BASE_REF="${V105_W2_BASE_REF:-1cf5f649}"

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "[!] Hãy chạy bằng quyền root hoặc sudo: sudo bash $0" >&2
  exit 1
fi

cd "${REPO_DIR}"
BASE_SHA="$(git rev-parse "${BASE_REF}^{commit}")"
if ! git merge-base --is-ancestor "${BASE_SHA}" HEAD; then
  echo "[FATAL W2 BASE] HEAD hiện tại không kế thừa từ mốc nền Production ${BASE_REF} (${BASE_SHA})!" >&2
  exit 1
fi
printf '%s\n' "${BASE_SHA}" > "${REPO_DIR}/.v105_w2_rollback_sha"

echo "=== [v10.5-W2 1/5] Kiểm định ranh giới Đợt W2 so với mốc nền ${BASE_SHA:0:8}: 0 migration drizzle/ mới ==="
NEW_MIGS="$(git diff --name-only "${BASE_SHA}..HEAD" -- drizzle/ || true)"
if [[ -n "${NEW_MIGS}" ]]; then
  echo "[FATAL W2 BOUNDARY] Đợt W2 nghiêm cấm thêm tệp migration phá vỡ tương thích lùi trong drizzle/: ${NEW_MIGS}" >&2
  exit 1
fi
echo " -> [PASS] Ranh giới Đợt W2 chuẩn: 0 tệp migration trong drizzle/ (bảng auth_rate_limits là expand-only tương thích lùi 100% với ${BASE_SHA:0:8})."

echo "=== [v10.5-W2 2/5] Build Docker image hoc-toan-app:latest & Kiểm định sạch INC-01 + sw.js W1 + bundle W2 ==="
if command -v docker >/dev/null 2>&1; then
  docker compose build
  if docker run --rm --entrypoint sh hoc-toan-app:latest -c 'test -e /app/app.db' 2>/dev/null; then
    echo "[FATAL INC-01] Image mới chứa /app/app.db trong layer tĩnh! Dừng khẩn cấp!" >&2
    exit 1
  fi
  if ! docker run --rm --entrypoint sh hoc-toan-app:latest -c 'grep -q "hoc-toan-static-v105-" /app/client/dist/sw.js' 2>/dev/null; then
    echo "[FATAL W1 SW] /app/client/dist/sw.js trong image chưa mang khóa hoc-toan-static-v105-!" >&2
    exit 1
  fi
  if ! docker run --rm --entrypoint sh hoc-toan-app:latest -c 'grep -q "/api/auth/staff-login" /app/client/dist/assets/*.js' 2>/dev/null; then
    echo "[FATAL W2 BUNDLE] Bundle JS trong image chưa chứa cổng nhân sự hợp nhất /api/auth/staff-login!" >&2
    exit 1
  fi
  echo " -> [PASS] Image hoc-toan-app:latest sạch INC-01, bảo toàn sw.js v10.5-W1 và chứa bundle /api/auth/staff-login v10.5-W2."
fi

echo "=== [v10.5-W2 3/5] Khởi chạy container mới & xóa cache cục bộ của Nginx (nếu có) ==="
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
  docker compose up -d
fi

if [[ -d /var/cache/nginx ]]; then
  find /var/cache/nginx -type f -delete 2>/dev/null || true
fi
if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet nginx; then
  systemctl reload nginx || true
fi

echo "=== [v10.5-W2 4/5] Dựng ảnh chụp Staging ẩn danh từ DB chỉ đọc & chạy Cổng Gate W2 đủ 18/18 (cô lập hoàn toàn) ==="
STG_TMP="/tmp/DS-STG-w2-deploy-gate-$$.db"
cleanup_stg() {
  rm -f "${STG_TMP}" "${STG_TMP}-wal" "${STG_TMP}-shm"
}
trap cleanup_stg EXIT

bun "${REPO_DIR}/scripts/build_staging_snapshot.ts" --source "${PROD_DB}" --out "${STG_TMP}"
bash "${REPO_DIR}/scripts/verify_v105_w2_gate.sh" "${PROD_DB}" "${STG_TMP}"

echo "=== [v10.5-W2 5/5] Chạy Smoke Chỉ Đọc <= 10 GET/HEAD trên Origin Production (0 credential, 0 ghi DB) ==="
bash "${REPO_DIR}/scripts/smoke_prod_readonly.sh" "http://127.0.0.1:3000" "${PROD_DB}"
echo "=== HOÀN TẤT TRIỂN KHAI ĐỢT W2 (NEO NỀN ${BASE_SHA:0:8} — P0-12..P0-29 & PERF-W2 ĐẠT 18/18)! ==="
