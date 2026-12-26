#!/usr/bin/env bash
# ==============================================================================
# scripts/deploy_w3_ui_mobile.sh — Triển khai Độc lập Đợt 3 (v10.4-W3 Web UI & Mobile APK)
# Phạm vi: Giao diện Web SPA, định tuyến tĩnh & hợp đồng Mobile APK ẩn giá (TUYỆT ĐỐI 0 CHẠM DB!)
# Yêu cầu tiên quyết: Đã vượt qua Cổng Gate 1 (v10.4-W1) và Gate 2 (v10.4-W2)
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "[!] Hãy chạy bằng quyền root hoặc sudo: sudo bash $0" >&2
  exit 1
fi

echo "=== [W3-1/4] Kiểm định ranh giới Đợt 3: 0 thêm migration SQLite mới (0 chạm DB) ==="
cd "${REPO_DIR}"
NEW_MIGS="$(git diff --name-only v10.4-w2..HEAD -- drizzle/ || true)"
if [[ -n "${NEW_MIGS}" ]]; then
  echo "[FATAL W3 BOUNDARY] Đợt 3 chỉ chạm tầng UI/SPA, nghiêm cấm có migration DB mới: ${NEW_MIGS}" >&2
  exit 1
fi
echo " -> [PASS] Ranh giới Đợt 3 chuẩn 100%: 0 migration SQLite phát sinh."

echo "=== [W3-2/4] Build image mới v10.4-W3 & Kiểm định chuẩn sạch INC-01 + Bundle sạch chuỗi cấm ==="
if command -v docker >/dev/null 2>&1; then
  docker compose build
  if docker run --rm --entrypoint sh hoc-toan-app:latest -c 'test -e /app/app.db' 2>/dev/null; then
    echo "[FATAL INC-01] Image mới chứa /app/app.db trong layer tĩnh! Dừng khẩn cấp!" >&2
    exit 1
  fi
  if docker run --rm --entrypoint sh hoc-toan-app:latest -c 'grep -rqE "Sạch Sổ Thuế|OwnerFloatingStudioDockV35|✏️ Sửa chữ trực tiếp|· Đôi bạn:" /app/client/dist/' 2>/dev/null; then
    echo "[FATAL W3 BUNDLE] client/dist trong image vẫn còn chuỗi UI cũ bị cấm!" >&2
    exit 1
  fi
  echo " -> [PASS] Image hoc-toan-app:latest sạch 100% (0 chứa /app/app.db, 0 chuỗi UI cũ trong /app/client/dist)."
fi

echo "=== [W3-3/4] Khởi chạy container mới v10.4-W3 (0 can thiệp tệp app.db đang chạy) ==="
if [[ -f "${REPO_DIR}/app.db" ]]; then
  touch "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
  chown 10001:10001 "${REPO_DIR}/app.db" "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
  chmod 600 "${REPO_DIR}/app.db" "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
fi
if command -v docker >/dev/null 2>&1; then
  docker compose up -d
fi

# Dọn cache HTML cục bộ của Nginx (nếu có proxy cache) để trình duyệt nhận ngay sw.js & asset hash mới
if [[ -d /var/cache/nginx ]]; then
  find /var/cache/nginx -type f -delete 2>/dev/null || true
fi
if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet nginx; then
  systemctl reload nginx || true
fi

echo "=== [W3-4/4] Chạy Cổng Nghiệm Thu Độc Lập Gate 3 (verify_w3_gate3.sh) ==="
bash "${REPO_DIR}/scripts/verify_w3_gate3.sh"
echo "=== HOÀN TẤT TRIỂN KHAI ĐỢT 3 (v10.4-W3 UI WEB & MOBILE APK — 31/31 HẠNG MỤC HOÀN TẤT)! ==="
