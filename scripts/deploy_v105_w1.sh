#!/usr/bin/env bash
# ==============================================================================
# scripts/deploy_v105_w1.sh — Triển Khai Độc Lập Đợt W1 Neo Đúng Production c044e94
# Phạm vi: P0-01..P0-11 (0 thêm migration SQLite, 0 chạm app.db Production, 0 đổi Auth)
# Neo nền mặc định: c044e94 (Production hiện hành; lưu SHA đầy đủ vào .v105_w1_rollback_sha)
# ==============================================================================
set -euo pipefail

export PATH="$HOME/.bun/bin:$PATH"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
BASE_REF="${V105_W1_BASE_REF:-c044e94}"

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "[!] Hãy chạy bằng quyền root hoặc sudo: sudo bash $0" >&2
  exit 1
fi

cd "${REPO_DIR}"
BASE_SHA="$(git rev-parse "${BASE_REF}^{commit}")"
if ! git merge-base --is-ancestor "${BASE_SHA}" HEAD; then
  echo "[FATAL W1 BASE] HEAD hiện tại không kế thừa từ mốc nền Production ${BASE_REF} (${BASE_SHA})!" >&2
  exit 1
fi
printf '%s\n' "${BASE_SHA}" > "${REPO_DIR}/.v105_w1_rollback_sha"

echo "=== [v10.5-W1 1/4] Kiểm định ranh giới Đợt W1 so với mốc nền ${BASE_SHA:0:7}: 0 migration SQLite mới ==="
NEW_MIGS="$(git diff --name-only "${BASE_SHA}..HEAD" -- drizzle/ || true)"
if [[ -n "${NEW_MIGS}" ]]; then
  echo "[FATAL W1 BOUNDARY] Đợt W1 nghiêm cấm thêm migration SQLite mới: ${NEW_MIGS}" >&2
  exit 1
fi
echo " -> [PASS] Ranh giới Đợt W1 chuẩn: 0 migration SQLite phát sinh so với ${BASE_SHA:0:7}."

echo "=== [v10.5-W1 2/4] Build Docker image hoc-toan-app:latest & Kiểm định sạch INC-01 + sw.js v10.5 ==="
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
  echo " -> [PASS] Image hoc-toan-app:latest sạch INC-01 và chứa sw.js default-deny v10.5."
fi

echo "=== [v10.5-W1 3/4] Khởi chạy container mới & xóa cache HTML/SW cục bộ của Nginx (nếu có) ==="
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

echo "=== [v10.5-W1 4/4] Dựng ảnh chụp Staging tạm từ DB chỉ đọc & chạy Cổng Gate W1 đủ 11/11 ==="
STG_TMP="/tmp/DS-STG-deploy-gate-$$.db"
cleanup_stg() {
  rm -f "${STG_TMP}" "${STG_TMP}-wal" "${STG_TMP}-shm"
}
trap cleanup_stg EXIT

bun "${REPO_DIR}/scripts/build_staging_snapshot.ts" --source "${PROD_DB}" --out "${STG_TMP}"
bash "${REPO_DIR}/scripts/verify_v105_w1_gate.sh" "${PROD_DB}" "http://127.0.0.1:3000" "${STG_TMP}"
echo "=== HOÀN TẤT TRIỂN KHAI ĐỢT W1 (NEO NỀN ${BASE_SHA:0:7} — P0-01..P0-11 ĐẠT 11/11)! ==="
