#!/usr/bin/env bash
# ==============================================================================
# scripts/deploy_w2_data_rbac.sh — Triển khai Độc lập Đợt 2 (v10.4-W2 Data, Catalog, Counts & RBAC)
# Phạm vi: Dữ liệu đơn nguồn, Taxonomy, Catalog 39k/7d, Course/Video counts & RBAC (0 chạm .tsx / .css / Mobile)
# Yêu cầu tiên quyết: Đã vượt qua Cổng Gate 1 (v10.4-W1)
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

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

echo "=== [W2-1/5] Build image mới v10.4-W2 & Kiểm định giữ nguyên chuẩn sạch INC-01 (0 chứa /app/app.db) ==="
cd "${REPO_DIR}"
if command -v docker >/dev/null 2>&1; then
  docker compose build
  if docker run --rm --entrypoint sh hoc-toan-app:latest -c 'test -e /app/app.db' 2>/dev/null; then
    echo "[FATAL INC-01] Image mới chứa /app/app.db trong layer tĩnh! Dừng khẩn cấp!" >&2
    exit 1
  fi
  echo " -> [PASS] Image hoc-toan-app:latest sạch 100% (0 chứa /app/app.db)."
fi

echo "=== [W2-2/5] Checkpoint WAL, dừng container & Chụp Snapshot riêng trước Đợt 2 (pre-w2-latest.db) ==="
if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q '^hoc-toan-app$'; then
  docker exec hoc-toan-app bun -e "import { Database } from 'bun:sqlite'; const db = new Database('/app/app.db'); db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close();" || true
  docker stop hoc-toan-app
fi

SNAP_PRE_W2="${BACKUP_DIR}/pre-w2-${STAMP}.db"
if [[ -f "${REPO_DIR}/app.db" ]]; then
  sqlite3 "${REPO_DIR}/app.db" "VACUUM INTO '${SNAP_PRE_W2}';"
  chmod 600 "${SNAP_PRE_W2}"
  ln -sfn "${SNAP_PRE_W2}" "${BACKUP_DIR}/pre-w2-latest.db"
  echo " -> Đã lưu Snapshot điểm khôi phục riêng của Đợt 2 tại: ${SNAP_PRE_W2}"
fi

echo "=== [W2-3/5] Áp migration 0086_v104_w2_data_archive_audit.sql & Chạy chuẩn hóa dữ liệu W2 ==="
if [[ -f "${REPO_DIR}/app.db" ]]; then
  MIG_PATH="${REPO_DIR}/drizzle/0086_v104_w2_data_archive_audit.sql"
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
    print(f" -> Applied 0086_v104_w2_data_archive_audit.sql (sha256={sha[:12]}...)")
else:
    print(" -> Migration 0086_v104_w2_data_archive_audit.sql already applied.")
con.close()
PY

  REPORT_PATH="${BACKUP_DIR}/w2-data-report-${STAMP}.json"
  if command -v docker >/dev/null 2>&1; then
    HGHD_AES_VAL=""
    [[ -f /etc/hghd/config_aes.key ]] && HGHD_AES_VAL="$(cat /etc/hghd/config_aes.key)"
    docker run --rm --user 0:0 \
      -e "HGHD_SECRET_ENCRYPTION_KEY=${HGHD_AES_VAL}" \
      -v "${REPO_DIR}/app.db:/srv/hoc-toan/app.db" \
      --entrypoint bun hoc-toan-app:latest \
      run /app/scripts/w2_data_remediation.ts /srv/hoc-toan/app.db --apply | tee "${REPORT_PATH}"
  elif command -v bun >/dev/null 2>&1; then
    bun run "${REPO_DIR}/scripts/w2_data_remediation.ts" "${REPO_DIR}/app.db" --apply | tee "${REPORT_PATH}"
  fi
  chmod 600 "${REPORT_PATH}"

  # BẮT BUỘC (AGENTS.md): touch lại -wal và -shm và trả quyền UID 10001 trước khi docker compose up
  touch "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
  chown 10001:10001 "${REPO_DIR}/app.db" "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
  chmod 600 "${REPO_DIR}/app.db" "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
fi

echo "=== [W2-4/5] Khởi chạy container mới v10.4-W2 ==="
if command -v docker >/dev/null 2>&1; then
  docker compose up -d
fi

echo "=== [W2-5/5] Chạy Cổng Nghiệm Thu Độc Lập Gate 2 (verify_w2_gate2.sh) ==="
bash "${REPO_DIR}/scripts/verify_w2_gate2.sh"
echo "=== HOÀN TẤT TRIỂN KHAI ĐỢT 2 (v10.4-W2 DATA, CATALOG & RBAC)! ==="
