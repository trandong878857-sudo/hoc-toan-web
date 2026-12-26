#!/usr/bin/env bash
# ==============================================================================
# deploy-all-debian13.sh — Kịch bản Triển khai Chuẩn Hợp đồng v10.3 trên Debian 13
#   1. Checkpoint WAL + Sao lưu nguyên tử bằng VACUUM INTO + mã hóa 1 chiều `age` (KEY-02 PUB)
#   2. Khởi tạo thư mục RAM /run/hghd-secrets (tmpfs 0400, UID 10001) & ghim /etc/hghd/approver_pubkeys.json (ro)
#   3. Áp migrations mới 0080..0084 (foreign_keys=OFF khi migrate) + chống bẫy xóa app.db-wal/-shm (AGENTS.md)
#   4. Khóa tron-de-api trên loopback/docker-bridge (cấm mở 0.0.0.0 ra Internet)
#   5. Khởi chạy hoc-toan-app (127.0.0.1:3000, UID 10001) + doc-worker (network_mode: none)
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
LOOPBACK="127.0.0.1"

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "[!] Hãy chạy bằng quyền root hoặc sudo: sudo bash $0" >&2
  exit 1
fi

echo "=== [0/6] Build image mới trong lúc app cũ vẫn chạy ==="
cd "${REPO_DIR}"
if command -v docker >/dev/null 2>&1; then
  mkdir -p /run/hghd-secrets /etc/hghd
  [[ -f /etc/hghd/approver_pubkeys.json ]] || echo '{"approvers":{},"witnessEd25519PublicKeyPem":""}' > /etc/hghd/approver_pubkeys.json
  docker compose build
fi

echo "=== [1/6] Checkpoint WAL, dừng app cũ & Sao lưu nguyên tử VACUUM INTO (0 dùng cp -a thô!) ==="
if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q '^hoc-toan-app$'; then
  docker exec hoc-toan-app bun -e "import { Database } from 'bun:sqlite'; const db = new Database('/app/app.db'); db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close();" || true
  docker stop hoc-toan-app
fi

BACKUP_DIR="/var/backups/hghd-encrypted"
mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"
STAMP="$(date +%Y%m%d-%H%M%S)"
SNAP_TMP="/tmp/hghd-snap-${STAMP}.db"

if [[ -f "${REPO_DIR}/app.db" ]]; then
  sqlite3 "${REPO_DIR}/app.db" "VACUUM INTO '${SNAP_TMP}';"
  if [[ -f "/etc/hghd/backup_age.pub" ]] && command -v age >/dev/null 2>&1; then
    age -R /etc/hghd/backup_age.pub -o "${BACKUP_DIR}/app-${STAMP}.db.age" "${SNAP_TMP}"
    shred -u "${SNAP_TMP}" 2>/dev/null || rm -f "${SNAP_TMP}"
    echo " -> Đã sao lưu mã hóa age bằng KEY-02 PUB (KEY-02 PRIV giữ ngoài host): ${BACKUP_DIR}/app-${STAMP}.db.age"
  else
    mv "${SNAP_TMP}" "${BACKUP_DIR}/app-${STAMP}.db"
    chmod 600 "${BACKUP_DIR}/app-${STAMP}.db"
    echo " -> Đã chụp VACUUM INTO an toàn tại: ${BACKUP_DIR}/app-${STAMP}.db (Hãy cài age + /etc/hghd/backup_age.pub để bật mã hóa 1 chiều)"
  fi
fi

echo "=== [2/6] Chuẩn bị RAM /run/hghd-secrets (tmpfs 0700, UID 10001) & sổ Public Key chỉ-đọc ==="
mkdir -p /run/hghd-secrets /etc/hghd
if ! mountpoint -q /run/hghd-secrets 2>/dev/null; then
  mount -t tmpfs -o "size=16m,mode=0700,uid=10001,gid=10001,nosuid,nodev,noexec" tmpfs /run/hghd-secrets
fi
if [[ ! -f /etc/hghd/approver_pubkeys.json ]]; then
  echo '{"approvers":{},"witnessEd25519PublicKeyPem":""}' > /etc/hghd/approver_pubkeys.json
fi
chmod 0444 /etc/hghd/approver_pubkeys.json
# Giữ .media-secret hiện hữu (mount ro) để không làm hỏng URL media đã ký;
# chỉ chuyển sang tmpfs khi đã có quy trình unseal sau reboot được kiểm chứng.
if [[ -f "${REPO_DIR}/.media-secret" ]]; then
  chown 10001:10001 "${REPO_DIR}/.media-secret"
  chmod 600 "${REPO_DIR}/.media-secret"
fi

echo "=== [3/6] Áp migrations additive 0080..0084 & Chống bẫy bind-mount WAL/SHM (AGENTS.md) ==="
if [[ -f "${REPO_DIR}/app.db" ]]; then
  for MIG in \
    "0080_phase0_p0_hardening.sql" \
    "0081_entitlements_commercial_v99.sql" \
    "0082_multi_teacher_oob_crypto_v99.sql" \
    "0083_worm_outbox_kms_v99.sql" \
    "0084_v103_phase2_complete_lock_and_ledger.sql" \
    "0085_v104_w1_containment.sql" \
    "0086_v104_w2_data_archive_audit.sql"; do
    MIG_PATH="${REPO_DIR}/drizzle/${MIG}"
    if [[ -f "${MIG_PATH}" ]]; then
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
    print(f" -> Applied {mig_path} (sha256={sha[:12]}...)")
con.close()
PY
    fi
  done
  # BẮT BUỘC (AGENTS.md): touch lại -wal và -shm trước khi docker compose up để Docker không biến chúng thành thư mục!
  touch "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
  chown 10001:10001 "${REPO_DIR}/app.db" "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
  chmod 600 "${REPO_DIR}/app.db" "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
  mkdir -p "${REPO_DIR}/blobs" "${REPO_DIR}/server/config"
  chown -R 10001:10001 "${REPO_DIR}/blobs" "${REPO_DIR}/server/config"
fi

echo "=== [4/6] Cài font MathType & Khóa dịch vụ tron-de-api trên Loopback ==="
if [[ -f "${REPO_DIR}/scripts/install-mathtype-debian13.sh" && ! -d /usr/local/share/fonts/mathtype ]]; then
  bash "${REPO_DIR}/scripts/install-mathtype-debian13.sh"
fi
if [[ -f "${REPO_DIR}/tron-de-api/scripts/install-debian13.sh" ]]; then
  if ! systemctl cat tron-de-api >/dev/null 2>&1; then
    bash "${REPO_DIR}/tron-de-api/scripts/install-debian13.sh"
  fi
  # Giữ nguyên khóa Trộn đề hiện tại từ .env để app và service không lệch khóa.
  KEY11="$(sed -n 's/^TRONDE_API_KEY=//p' "${REPO_DIR}/.env" 2>/dev/null | tail -n 1)"
  if [[ -z "${KEY11}" && -f /etc/tron-de-api.env ]]; then
    KEY11="$(sed -n 's/^TRONDE_API_KEYS=//p' /etc/tron-de-api.env | tail -n 1)"
  fi
  if [[ -z "${KEY11}" ]]; then
    KEY11="$(openssl rand -hex 32)"
    printf '\nTRONDE_API_KEY=%s\n' "${KEY11}" >> "${REPO_DIR}/.env"
    chmod 600 "${REPO_DIR}/.env"
  fi
  printf '%s' "${KEY11}" > /run/hghd-secrets/key11_tronde_internal
  chown 10001:10001 /run/hghd-secrets/key11_tronde_internal
  chmod 0400 /run/hghd-secrets/key11_tronde_internal
  DOCKER_GW="$(ip -4 addr show docker0 2>/dev/null | awk '/inet / {split($2,a,"/"); print a[1]}' || echo "${LOOPBACK}")"
  cat > /etc/tron-de-api.env <<ENV
TRONDE_HOST=${DOCKER_GW}
TRONDE_PORT=8000
TRONDE_WORKERS=2
TRONDE_DATA_DIR=/var/lib/tron-de-api
TRONDE_API_KEYS=${KEY11}
TRONDE_MAX_UPLOAD_MB=32
TRONDE_RATE_LIMIT=120
ENV
  chmod 600 /etc/tron-de-api.env
  systemctl restart tron-de-api || true
fi

echo "=== [5/6] Khởi chạy hoc-toan-app (127.0.0.1:3000) & doc-worker (network_mode: none) ==="
cd "${REPO_DIR}"
if command -v docker >/dev/null 2>&1; then
  docker compose up -d
else
  bun install --frozen-lockfile
  bun run typecheck
  bun run build:client
fi

echo "=== [6/6] Nghiệm thu Healthz & Chế độ Niêm phong ==="
for _ in $(seq 1 90); do
  if curl -fsS "http://${LOOPBACK}:3000/healthz" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
curl -fsS "http://${LOOPBACK}:3000/healthz" && echo
curl -fsS "http://${LOOPBACK}:3000/health/seal-status" || true
echo
echo "=== HOÀN TẤT DEPLOY HỢP ĐỒNG BẢO MẬT v10.3 TRÊN DEBIAN 13! ==="
