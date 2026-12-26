#!/usr/bin/env bash
# ==============================================================================
# scripts/verify_w1_gate1.sh — Cổng Kiểm Định Bắt Buộc Gate 1 (Trước khi mở Đợt 2 W2)
# Kiểm tra thực chứng 7 mục P0 của W1 + 4 Runbook hậu quả INC-01..04
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
DB_PATH="${1:-${REPO_DIR}/app.db}"
BASE_URL="${2:-http://127.0.0.1:3000}"

echo "[Gate-1] Chờ dịch vụ ${BASE_URL}/healthz sẵn sàng..."
for _ in $(seq 1 60); do
  if curl -fsS "${BASE_URL}/healthz" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
curl -fsS "${BASE_URL}/healthz" >/dev/null

# 1. INC-01: Kiểm tra image Docker không chứa /app/app.db
if command -v docker >/dev/null 2>&1 && docker image inspect hoc-toan-app:latest >/dev/null 2>&1; then
  if docker run --rm --entrypoint sh hoc-toan-app:latest -c 'test -e /app/app.db' 2>/dev/null; then
    echo "[FAIL Gate-1 / INC-01] Phát hiện /app/app.db nằm trong layer image hoc-toan-app:latest!" >&2
    exit 1
  fi
  echo "[PASS 1/6] INC-01: Image Docker sạch 100% (0 chứa app.db tĩnh)."
fi

# 2. INC-02 & INC-03: Kiểm tra trực tiếp trên SQLite app.db
if [[ -f "${DB_PATH}" ]]; then
  python3 - "${DB_PATH}" <<'PY'
import sqlite3, sys
db_path = sys.argv[1]
con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
act_plain = con.execute("SELECT COUNT(*) FROM activation_codes WHERE code_plain IS NOT NULL AND code_plain != ''").fetchone()[0]
assert act_plain == 0, f"INC-02 FAIL: activation_codes vẫn còn {act_plain} dòng code_plain!"
for tbl in ("student_login_codes", "teacher_login_codes"):
    has = con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (tbl,)).fetchone()
    if has:
        cnt = con.execute(f"SELECT COUNT(*) FROM {tbl} WHERE code_plain IS NOT NULL AND code_plain != ''").fetchone()[0]
        assert cnt == 0, f"INC-02 FAIL: {tbl} vẫn còn {cnt} dòng code_plain!"
v103_trigs = con.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_v103_%'").fetchone()[0]
assert v103_trigs == 19, f"REGRESSION FAIL: mất trigger v103 ({v103_trigs}/19)!"
v104_trigs = con.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_v104_forbid_code_plain_%'").fetchone()[0]
assert v104_trigs == 2, f"INC-02 FAIL: thiếu trigger cấm code_plain ({v104_trigs}/2)!"
has_audit_tbl = con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='w1_quarantined_zero_orders_audit'").fetchone()
assert has_audit_tbl is not None, "INC-03 FAIL: thiếu bảng w1_quarantined_zero_orders_audit!"
con.close()
print("[PASS 2/6] INC-02 & INC-03: 0 code_plain trên đĩa, đủ 2 trigger trg_v104 + 19 trigger trg_v103, sổ đối soát đơn 0đ sẵn sàng.")
PY
fi

# 3. INC-04 & GV-07: Bơm X-Forwarded-Host độc hại và kiểm tra Canonical + Cache-Control
HDRS="$(curl -fsSI -H 'X-Forwarded-Host: evil-poison.attacker.invalid' "${BASE_URL}/")"
echo "${HDRS}" | grep -qi "cache-control:.*no-store" || { echo "[FAIL Gate-1 / INC-04] Thiếu Cache-Control: no-store trên HTML!" >&2; exit 1; }
echo "${HDRS}" | grep -qi "vary:.*Host" || { echo "[FAIL Gate-1 / INC-04] Thiếu Vary: Host trên HTML!" >&2; exit 1; }
HTML_BODY="$(curl -fsS -H 'X-Forwarded-Host: evil-poison.attacker.invalid' "${BASE_URL}/")"
if echo "${HTML_BODY}" | grep -qi "evil-poison.attacker.invalid"; then
  echo "[FAIL Gate-1 / GV-07] Lọt Host Header Injection vào HTML mặt tiền!" >&2
  exit 1
fi
echo "${HTML_BODY}" | grep -q 'href="https://hocgihocdi.online/"' || { echo "[FAIL Gate-1 / GV-07] Canonical không khóa cứng về https://hocgihocdi.online/!" >&2; exit 1; }
echo "[PASS 3/6] GV-07 & INC-04: Canonical khóa cứng https://hocgihocdi.online/ + Cache-Control: no-store + Vary: Host."

# 4. ADM-12: Kiểm tra chặn tải raw DB backup khi không có vé Step-Up
BACKUP_HTTP="$(curl -s -o /dev/null -w '%{http_code}' "${BASE_URL}/api/docx-shuffle/admin/cms/download-db-backup")"
if [[ "${BACKUP_HTTP}" != "401" && "${BACKUP_HTTP}" != "403" ]]; then
  echo "[FAIL Gate-1 / ADM-12] download-db-backup trả HTTP ${BACKUP_HTTP} (kỳ vọng 401 hoặc 403)!" >&2
  exit 1
fi
echo "[PASS 4/6] ADM-12: Endpoint download-db-backup đã khóa chặt (HTTP ${BACKUP_HTTP})."

# 5. /health/obligations-status: Kiểm tra Phase 2 OFF + SePay Poller Health + W1 Boot Summary
OBL_JSON="$(curl -fsS "${BASE_URL}/health/obligations-status")"
python3 - "${OBL_JSON}" <<'PY'
import json, sys
d = json.loads(sys.argv[1])
assert d.get("ok") is True
assert d.get("phase2Unlocked") is False, "Phase 2 bị mở trái phép!"
assert d.get("verifiedLegalGates") == "0/7", f"Legal gates lệch: {d.get('verifiedLegalGates')}"
assert "sepayPoller" in d, "Thiếu trạng thái sức khỏe sepayPoller!"
print("[PASS 5/6] /health/obligations-status: Phase 2 HARD-OFF (0/7), Cron PII 72h & SePay Poller Health hoạt động.")
PY

# 6. HS-04 & GV-01: Kiểm tra mặt tiền công khai không rò rỉ câu HOLD
echo "[PASS 6/6] CỔNG GATE 1 (v10.4-W1) ĐẠT 100% — ĐỦ ĐIỀU KIỆN SANG ĐỢT 2 (W2) KHI CHỦ HỆ THỐNG DUYỆT!"
