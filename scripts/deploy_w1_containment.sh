#!/usr/bin/env bash
# ==============================================================================
# scripts/deploy_w1_containment.sh — Triển khai Độc lập Đợt 1 (v10.4-W1 Containment P0 + INC-01..04)
# Phạm vi: Thuần Server / SQL / Docker (0 chạm UI .tsx, 0 chạm Mobile APK)
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
BACKUP_DIR="/var/backups/hghd-encrypted"
STAMP="$(date +%Y%m%d-%H%M%S)"

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "[!] Hãy chạy bằng quyền root hoặc sudo: sudo bash $0" >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}" /run/hghd-secrets /etc/hghd
chmod 700 "${BACKUP_DIR}"

echo "=== [W1-1/6] Cài khóa mã hóa ngoài DB (AES-256-GCM at-rest cho cấu hình SePay) ==="
if ! mountpoint -q /run/hghd-secrets 2>/dev/null; then
  mount -t tmpfs -o "size=16m,mode=0700,uid=10001,gid=10001,nosuid,nodev,noexec" tmpfs /run/hghd-secrets
fi
if [[ ! -f /etc/hghd/config_aes.key ]]; then
  openssl rand -hex 32 > /etc/hghd/config_aes.key
  chown 10001:10001 /etc/hghd/config_aes.key
  chmod 0400 /etc/hghd/config_aes.key
fi
cp -f /etc/hghd/config_aes.key /run/hghd-secrets/key_v104_config_aes
chown 10001:10001 /run/hghd-secrets/key_v104_config_aes
chmod 0400 /run/hghd-secrets/key_v104_config_aes

if [[ -f "${REPO_DIR}/.env" ]] && ! grep -q '^HGHD_SECRET_ENCRYPTION_KEY=' "${REPO_DIR}/.env"; then
  printf '\nHGHD_SECRET_ENCRYPTION_KEY=%s\n' "$(cat /etc/hghd/config_aes.key)" >> "${REPO_DIR}/.env"
  chmod 600 "${REPO_DIR}/.env"
fi

echo "=== [W1-2/6] INC-01: Build image sạch (.dockerignore chặn app.db/blobs) & Kiểm định 0 lọt app.db vào layer ==="
cd "${REPO_DIR}"
OLD_IMG_ID=""
if command -v docker >/dev/null 2>&1; then
  OLD_IMG_ID="$(docker images -q hoc-toan-app:latest 2>/dev/null | head -n 1 || true)"
  docker compose build
  # Chứng minh tuyệt đối image mới KHÔNG chứa /app/app.db bên trong layer tĩnh
  if docker run --rm --entrypoint sh hoc-toan-app:latest -c 'test -e /app/app.db' 2>/dev/null; then
    echo "[FATAL INC-01] Image mới vẫn chứa /app/app.db! Dừng khẩn cấp để bảo vệ dữ liệu!" >&2
    exit 1
  fi
  echo " -> [PASS INC-01] Image hoc-toan-app mới sạch 100% (0 chứa /app/app.db trong layer)."
fi

echo "=== [W1-3/6] Checkpoint WAL, dừng container cũ & Chụp Snapshot trước W1 (phục vụ Rollback riêng W1) ==="
if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q '^hoc-toan-app$'; then
  docker exec hoc-toan-app bun -e "import { Database } from 'bun:sqlite'; const db = new Database('/app/app.db'); db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close();" || true
  docker stop hoc-toan-app
fi

SNAP_PRE_W1="${BACKUP_DIR}/pre-w1-${STAMP}.db"
if [[ -f "${REPO_DIR}/app.db" ]]; then
  sqlite3 "${REPO_DIR}/app.db" "VACUUM INTO '${SNAP_PRE_W1}';"
  chmod 600 "${SNAP_PRE_W1}"
  ln -sfn "${SNAP_PRE_W1}" "${BACKUP_DIR}/pre-w1-latest.db"
  echo " -> Đã lưu Snapshot điểm khôi phục riêng của Đợt 1 tại: ${SNAP_PRE_W1}"
fi

echo "=== [W1-4/6] INC-02 & INC-03: Áp migration 0085 & Quét hậu quả code_plain + đơn 0đ lọt lịch sử ==="
if [[ -f "${REPO_DIR}/app.db" ]]; then
  MIG_PATH="${REPO_DIR}/drizzle/0085_v104_w1_containment.sql"
  python3 - "${REPO_DIR}/app.db" "${MIG_PATH}" <<'PY'
import hashlib, sqlite3, sys, time
db_path, mig_path = sys.argv[1], sys.argv[2]
raw_sql = open(mig_path, "r", encoding="utf-8").read()
sha = hashlib.sha256(raw_sql.encode("utf-8")).hexdigest()
con = sqlite3.connect(db_path)
con.execute("PRAGMA foreign_keys = OFF")
con.execute("CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash text NOT NULL, created_at numeric)")
exists = con.execute("SELECT 1 FROM __drizzle_migrations WHERE hash = ?", (sha,)).fetchone()
if not exists:
    for stmt in raw_sql.split("--> statement-breakpoint"):
        s = stmt.strip()
        if not s:
            continue
        try:
            con.executescript(s)
        except sqlite3.OperationalError as e:
            if "duplicate column name" not in str(e).lower():
                raise
    con.execute("INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)", (sha, int(time.time() * 1000)))
    con.commit()
    print(f" -> Applied 0085_v104_w1_containment.sql (sha256={sha[:12]}...)")
else:
    print(" -> Migration 0085_v104_w1_containment.sql already applied.")
con.close()
PY

  # Chạy kịch bản đối soát INC-02 & INC-03 và ghi biên bản JSON
  REPORT_PATH="${BACKUP_DIR}/w1-incident-report-${STAMP}.json"
  if command -v docker >/dev/null 2>&1; then
    HGHD_AES_VAL="$(cat /etc/hghd/config_aes.key)"
    docker run --rm --user 0:0 \
      -e "HGHD_SECRET_ENCRYPTION_KEY=${HGHD_AES_VAL}" \
      -v "${REPO_DIR}/app.db:/srv/hoc-toan/app.db" \
      --entrypoint bun hoc-toan-app:latest \
      run /app/scripts/w1_post_exposure_remediation.ts /srv/hoc-toan/app.db --apply | tee "${REPORT_PATH}"
  elif command -v bun >/dev/null 2>&1; then
    HGHD_SECRET_ENCRYPTION_KEY="$(cat /etc/hghd/config_aes.key)" \
      bun run "${REPO_DIR}/scripts/w1_post_exposure_remediation.ts" "${REPO_DIR}/app.db" --apply | tee "${REPORT_PATH}"
  fi
  chmod 600 "${REPORT_PATH}"

  # BẮT BUỘC (AGENTS.md): touch lại -wal và -shm và trả quyền UID 10001 trước khi docker compose up
  touch "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
  chown 10001:10001 "${REPO_DIR}/app.db" "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
  chmod 600 "${REPO_DIR}/app.db" "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
fi

echo "=== [W1-5/6] Khởi chạy container mới & Dọn sạch Docker image cũ từng lọt app.db (INC-01) + Xả Cache HTML (INC-04) ==="
if command -v docker >/dev/null 2>&1; then
  docker compose up -d
  if [[ -n "${OLD_IMG_ID}" ]]; then
    NEW_IMG_ID="$(docker images -q hoc-toan-app:latest 2>/dev/null | head -n 1 || true)"
    if [[ "${OLD_IMG_ID}" != "${NEW_IMG_ID}" ]]; then
      docker rmi "${OLD_IMG_ID}" 2>/dev/null || true
    fi
  fi
  docker image prune -f >/dev/null 2>&1 || true
  docker builder prune -f >/dev/null 2>&1 || true
fi

# INC-04: Xóa cache proxy cục bộ nếu có
if [[ -d /var/cache/nginx ]]; then
  find /var/cache/nginx -type f -delete || true
fi
if command -v nginx >/dev/null 2>&1 && systemctl is-active --quiet nginx 2>/dev/null; then
  nginx -s reload || true
fi

echo "=== [W1-6/6] Chạy Cổng Nghiệm Thu Độc Lập Gate 1 (verify_w1_gate1.sh) ==="
bash "${REPO_DIR}/scripts/verify_w1_gate1.sh"
echo "=== HOÀN TẤT TRIỂN KHAI ĐỢT 1 (v10.4-W1 CONTAINMENT P0)! ==="
