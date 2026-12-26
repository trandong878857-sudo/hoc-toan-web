#!/usr/bin/env bash
# ==============================================================================
# scripts/rollback_w1.sh — Kịch Bản Rollback Độc Lập Riêng Đợt 1 (v10.4-W1 -> v10.3)
# Cách dùng:
#   sudo bash scripts/rollback_w1.sh                     # Rollback code về 19a829f + gỡ trigger W1 (giữ nguyên code_plain='' an toàn)
#   sudo bash scripts/rollback_w1.sh --restore-snapshot  # Rollback cả code + khôi phục nguyên bản pre-w1-latest.db
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
TARGET_COMMIT="${W1_ROLLBACK_COMMIT:-19a829f85a45a0aa60a4b13c4ec3535bfd4e39ba}"
RESTORE_SNAP=0
if [[ "${1:-}" == "--restore-snapshot" ]]; then
  RESTORE_SNAP=1
fi

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "[!] Hãy chạy bằng quyền root hoặc sudo: sudo bash $0" >&2
  exit 1
fi

echo "=== [Rollback-W1 1/4] Checkpoint WAL & Dừng container hoc-toan-app ==="
if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q '^hoc-toan-app$'; then
  docker exec hoc-toan-app bun -e "import { Database } from 'bun:sqlite'; const db = new Database('/app/app.db'); db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close();" || true
  docker stop hoc-toan-app
fi

echo "=== [Rollback-W1 2/4] Hoàn tác trạng thái SQLite W1 tương thích v10.3 ==="
if [[ "${RESTORE_SNAP}" -eq 1 ]]; then
  SNAP="/var/backups/hghd-encrypted/pre-w1-latest.db"
  if [[ ! -f "${SNAP}" ]]; then
    echo "[!] Không tìm thấy ${SNAP} để khôi phục!" >&2
    exit 1
  fi
  cp -f "${SNAP}" "${REPO_DIR}/app.db"
  rm -f "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
  echo " -> Đã khôi phục bản chụp DB trước W1: ${SNAP}"
elif [[ -f "${REPO_DIR}/app.db" ]]; then
  # Giải mã sepay_secret_config_v36 về JSON trước khi quay về code v10.3 (v10.3 chưa có bộ giải mã enc:v104:aes256gcm:)
  if [[ -f /etc/hghd/config_aes.key ]] && command -v docker >/dev/null 2>&1 && docker image inspect hoc-toan-app:latest >/dev/null 2>&1; then
    HGHD_AES_VAL="$(cat /etc/hghd/config_aes.key)"
    docker run --rm --user 0:0 \
      -e "HGHD_SECRET_ENCRYPTION_KEY=${HGHD_AES_VAL}" \
      -v "${REPO_DIR}/app.db:/srv/hoc-toan/app.db" \
      --entrypoint bun hoc-toan-app:latest \
      -e "import { Database } from 'bun:sqlite'; import { decryptConfigEnvelopeV104 } from '/app/server/src/policy/approvedBankSql.ts'; const db = new Database('/srv/hoc-toan/app.db'); const r = db.query('SELECT config_json FROM sepay_secret_config_v36 WHERE id = 1').get() as any; if (r?.config_json?.startsWith('enc:v104:')) { db.query('UPDATE sepay_secret_config_v36 SET config_json = ? WHERE id = 1').run(decryptConfigEnvelopeV104(r.config_json)); } db.close();" || true
  fi
  python3 - "${REPO_DIR}/app.db" <<'PY'
import sqlite3, sys
con = sqlite3.connect(sys.argv[1])
con.executescript("""
  DROP TRIGGER IF EXISTS trg_v104_forbid_code_plain_ins;
  DROP TRIGGER IF EXISTS trg_v104_forbid_code_plain_upd;
""")
has_q = con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='w1_quarantined_zero_orders_audit'").fetchone()
if has_q:
    q_ids = [r[0] for r in con.execute("SELECT order_id FROM w1_quarantined_zero_orders_audit WHERE order_table='orders'").fetchall()]
    for oid in q_ids:
        con.execute("UPDATE orders SET status = 'paid' WHERE id = ?", (oid,))
    con.execute("DELETE FROM w1_quarantined_zero_orders_audit")
has_eb = con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='w1_quarantined_enrollments_backup'").fetchone()
if has_eb:
    rows = con.execute("SELECT enrollment_id, student_id, course_id, activation_code_id FROM w1_quarantined_enrollments_backup").fetchall()
    for eid, sid, cid, aid in rows:
        con.execute(
            "INSERT OR IGNORE INTO course_enrollments (id, student_id, course_id, activation_code_id, created_at) VALUES (?, ?, ?, ?, strftime('%s','now')*1000)",
            (eid, sid, cid, aid),
        )
    con.execute("DELETE FROM w1_quarantined_enrollments_backup")
con.commit()
con.close()
print(" -> Đã gỡ trigger W1 và hoàn trả trạng thái đơn/ghi danh tương thích ngược v10.3.")
PY
fi

touch "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
chown 10001:10001 "${REPO_DIR}/app.db" "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
chmod 600 "${REPO_DIR}/app.db" "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"

echo "=== [Rollback-W1 3/4] Quay mã nguồn về mốc trước W1 (${TARGET_COMMIT}) & Build lại ==="
cd "${REPO_DIR}"
git checkout "${TARGET_COMMIT}"
if command -v docker >/dev/null 2>&1; then
  docker compose build
  docker compose up -d
fi

echo "=== [Rollback-W1 4/4] Kiểm tra /healthz sau Rollback ==="
for _ in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:3000/healthz" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
curl -fsS "http://127.0.0.1:3000/healthz" && echo
echo "=== ĐÃ ROLLBACK ĐỘC LẬP ĐỢT 1 (v10.4-W1) VỀ ${TARGET_COMMIT} THÀNH CÔNG! ==="
