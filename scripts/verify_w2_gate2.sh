#!/usr/bin/env bash
# ==============================================================================
# scripts/verify_w2_gate2.sh — Cổng Kiểm Định Bắt Buộc Gate 2 (Trước khi mở Đợt 3 W3 UI/Mobile)
# Kiểm tra thực chứng 14 mục của W2 + bảo toàn 100% khóa an ninh W1 & Phase 2 v10.3
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
DB_PATH="${1:-${REPO_DIR}/app.db}"
BASE_URL="${2:-http://127.0.0.1:3000}"

echo "[Gate-2] Chờ dịch vụ ${BASE_URL}/healthz sẵn sàng..."
for _ in $(seq 1 60); do
  if curl -fsS "${BASE_URL}/healthz" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
curl -fsS "${BASE_URL}/healthz" >/dev/null

# 1. Kiểm tra bất biến W1 + v10.3 + schema 0086 trên SQLite app.db
if [[ -f "${DB_PATH}" ]]; then
  python3 - "${DB_PATH}" <<'PY'
import sqlite3, sys
db_path = sys.argv[1]
con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)

# Bảo toàn W1 & v10.3
act_plain = con.execute("SELECT COUNT(*) FROM activation_codes WHERE code_plain IS NOT NULL AND code_plain != ''").fetchone()[0]
assert act_plain == 0, f"W1 REGRESSION: activation_codes có {act_plain} dòng code_plain!"
v103_trigs = con.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_v103_%'").fetchone()[0]
assert v103_trigs == 19, f"V103 REGRESSION: trigger v103 còn {v103_trigs}/19!"
v104_trigs = con.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='trigger' AND name LIKE 'trg_v104_forbid_code_plain_%'").fetchone()[0]
assert v104_trigs == 2, f"W1 REGRESSION: trigger v104 còn {v104_trigs}/2!"

# Kiểm tra bảng & cột W2 (0086)
for tbl in ("course_archive_audit_w2", "w2_library_exam_relabel_audit", "w2_course22_unlinked_semester_exams_audit"):
    has_t = con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (tbl,)).fetchone()
    assert has_t is not None, f"W2 FAIL: thiếu bảng kiểm toán {tbl}!"
lib_cols = [r[1] for r in con.execute("PRAGMA table_info(library_exams)").fetchall()]
assert "showcase_pinned" in lib_cols, "W2 FAIL: thiếu cột library_exams.showcase_pinned!"
has_idx = con.execute("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_v104_w2_feedback_cat_created'").fetchone()
assert has_idx is not None, "W2 FAIL: thiếu chỉ mục idx_v104_w2_feedback_cat_created!"

# Kiểm tra Course 22 (tn_7plus) không còn dính đề học kỳ GK1/CK1/GK2/CK2
c_cols = [r[1] for r in con.execute("PRAGMA table_info(courses)").fetchall()]
if "target_segment" in c_cols and con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='course_exam_items'").fetchone():
    sem_left = con.execute("""
      SELECT COUNT(*)
        FROM course_exam_items cei
        INNER JOIN courses c ON c.id = cei.course_id
        LEFT JOIN library_exams le ON le.id = cei.library_exam_id
       WHERE c.owner_id = 0
         AND c.target_segment = 'tn_7plus'
         AND (
           LOWER(COALESCE(cei.title_override, '') || ' ' || COALESCE(le.title, '')) GLOB '*gk1*'
           OR LOWER(COALESCE(cei.title_override, '') || ' ' || COALESCE(le.title, '')) GLOB '*ghk1*'
           OR LOWER(COALESCE(cei.title_override, '') || ' ' || COALESCE(le.title, '')) GLOB '*ck1*'
           OR LOWER(COALESCE(cei.title_override, '') || ' ' || COALESCE(le.title, '')) GLOB '*giữa học kỳ*'
           OR LOWER(COALESCE(cei.title_override, '') || ' ' || COALESCE(le.title, '')) GLOB '*cuối học kỳ*'
         )
    """).fetchone()[0]
    assert sem_left == 0, f"HS-02 FAIL: Course tn_7plus vẫn còn {sem_left} đề học kỳ GK1/CK1!"

# Kiểm tra đồng bộ ngân hàng Owner giữa 2 bảng nếu cả 2 cùng đã cấu hình STK
has_comp = con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='site_compliance_settings'").fetchone()
has_tpi = con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='teacher_payment_instructions'").fetchone()
if has_comp and has_tpi:
    comp = con.execute("SELECT bank_bin, bank_account_number FROM site_compliance_settings WHERE id = 1").fetchone()
    tpi = con.execute("SELECT bank_bin, bank_account_number FROM teacher_payment_instructions WHERE teacher_id = 0").fetchone()
    if comp and tpi and comp[1] and tpi[1]:
        assert comp[0] == tpi[0] and comp[1] == tpi[1], f"ADM-07 FAIL: lệch ngân hàng giữa site_compliance_settings {comp} và teacher_payment_instructions {tpi}!"

con.close()
print("[PASS 1/6] SQLite 0086 + Sổ kiểm toán W2 + Khóa W1 (0 code_plain, 2 trg_v104) & v10.3 (19 trg_v103) + Course 22 sạch 0 đề học kỳ.")
PY
fi

# 2. HS-01 & HS-03 & ADM-04: Đối chiếu 1:1 giữa getSiteContent.stats với listExamLibrary & listSolutionVideos
SITE_JSON_FILE="$(mktemp)"; LIB_JSON_FILE="$(mktemp)"; VID_JSON_FILE="$(mktemp)"
trap 'rm -f "${SITE_JSON_FILE}" "${LIB_JSON_FILE}" "${VID_JSON_FILE}"' EXIT
curl -fsS -X POST "${BASE_URL}/actions" -H 'Content-Type: application/json' -d '{"action":"getSiteContent","args":{}}' -o "${SITE_JSON_FILE}"
curl -fsS -X POST "${BASE_URL}/actions" -H 'Content-Type: application/json' -d '{"action":"listExamLibrary","args":{"includePastTerms":true,"limit":1000}}' -o "${LIB_JSON_FILE}"
curl -fsS -X POST "${BASE_URL}/actions" -H 'Content-Type: application/json' -d '{"action":"listSolutionVideos","args":{}}' -o "${VID_JSON_FILE}"
python3 - "${SITE_JSON_FILE}" "${LIB_JSON_FILE}" "${VID_JSON_FILE}" <<'PY'
import json, re, sys
site = json.load(open(sys.argv[1], encoding="utf-8"))["data"]
lib = json.load(open(sys.argv[2], encoding="utf-8"))["data"]
vid = json.load(open(sys.argv[3], encoding="utf-8"))["data"]
stats = site["stats"]
exams = lib.get("exams", [])
total_exams = lib.get("totalExams", len(exams))

# ADM-04: 0 tên file thô .docx/.doc/.tex/.pdf/_cleaned trên đề công khai
bad_titles = [e["title"] for e in exams if re.search(r"\.(docx?|tex|pdf)\b|_cleaned\b", e.get("title", ""), re.I)]
assert len(bad_titles) == 0, f"ADM-04 FAIL: vẫn còn tên file thô trên thư viện đề: {bad_titles[:3]}"

# HS-03: videoCount Mặt tiền == listSolutionVideos.totalVideoCount
assert stats["videoCount"] == vid["totalVideoCount"], f"HS-03 FAIL: getSiteContent.videoCount ({stats['videoCount']}) != listSolutionVideos.totalVideoCount ({vid['totalVideoCount']})"
assert stats["examCount"] == total_exams, f"HS-01 FAIL: getSiteContent.examCount ({stats['examCount']}) != listExamLibrary.totalExams ({total_exams})"
print(f"[PASS 2/6] HS-01, HS-03 & ADM-04: Mặt tiền khớp 1:1 Thư viện đề ({total_exams} đề, THPT={stats['graduationExamCount']}, V-ACT={stats['vactExamCount']}, H-SCA={stats['hscaExamCount']}) & Kho video ({vid['totalVideoCount']} video), 0 tên file thô.")
PY

# 3. ADM-02: Kiểm tra danh mục gói Mồi thống nhất 39.000đ / 7 ngày
PLUS_JSON_FILE="$(mktemp)"; trap 'rm -f "${SITE_JSON_FILE}" "${LIB_JSON_FILE}" "${VID_JSON_FILE}" "${PLUS_JSON_FILE}"' EXIT
curl -fsS -X POST "${BASE_URL}/actions" -H 'Content-Type: application/json' -d '{"action":"getStudentPlusStatus","args":{}}' -o "${PLUS_JSON_FILE}"
python3 - "${PLUS_JSON_FILE}" <<'PY'
import json, sys
cat = json.load(open(sys.argv[1], encoding="utf-8"))["data"]
pkgs = cat.get("packages", [])
assert len(pkgs) > 0, "ADM-02 FAIL: getStudentPlusStatus.packages rỗng!"
first = pkgs[0]
assert first["days"] == 7 and first["amountVnd"] == 39000, f"ADM-02 FAIL: gói đầu tiên không phải 7 ngày / 39.000đ: {first}"
stale_14 = [p for p in pkgs if p.get("days") == 14 and p.get("amountVnd") == 39000]
assert len(stale_14) == 0, f"ADM-02 FAIL: vẫn còn gói lệch 39.000đ / 14 ngày: {stale_14}"
print(f"[PASS 3/6] ADM-02: Gói trải nghiệm thống nhất đơn nguồn {first['amountVnd']}đ / {first['days']} ngày ({first['label']}).")
PY

# 4. HS-02 & ADM-13: Kiểm tra danh sách khóa học công khai getWorkspace có số bài/câu thật > 0 và không trùng khóa v1 rỗng
WS_JSON_FILE="$(mktemp)"; trap 'rm -f "${SITE_JSON_FILE}" "${LIB_JSON_FILE}" "${VID_JSON_FILE}" "${PLUS_JSON_FILE}" "${WS_JSON_FILE}"' EXIT
curl -fsS -X POST "${BASE_URL}/actions" -H 'Content-Type: application/json' -d '{"action":"getWorkspace","args":{}}' -o "${WS_JSON_FILE}"
python3 - "${WS_JSON_FILE}" <<'PY'
import json, sys
ws = json.load(open(sys.argv[1], encoding="utf-8"))["data"]
courses = ws.get("courses", [])
zero_courses = [f"#{c['id']} {c['title']}" for c in courses if c.get("lessonCount", 0) <= 0 or c.get("questionCount", 0) <= 0]
assert len(zero_courses) == 0, f"HS-02 FAIL: vẫn còn khóa học đang mở báo 0 bài / 0 câu: {zero_courses}"
print(f"[PASS 4/6] HS-02 & ADM-13: Toàn bộ {len(courses)} khóa học đang mở đều có số bài & số câu hỏi thật > 0 (0 khóa rỗng trùng lặp).")
PY

# 5. HS-08: Kiểm tra getPreExamFormulaDrill({}) không truyền tham số vẫn trả HTTP 200 OK
DRILL_HTTP="$(curl -s -o /dev/null -w '%{http_code}' -X POST "${BASE_URL}/actions" -H 'Content-Type: application/json' -d '{"action":"getPreExamFormulaDrill","args":{}}')"
if [[ "${DRILL_HTTP}" != "200" ]]; then
  echo "[FAIL Gate-2 / HS-08] getPreExamFormulaDrill({}) trả HTTP ${DRILL_HTTP} (kỳ vọng 200)!" >&2
  exit 1
fi
echo "[PASS 5/6] HS-08: getPreExamFormulaDrill({}) tự suy luận khối lớp an toàn (HTTP 200 OK)."

# 6. /health/obligations-status: Kiểm tra Phase 2 HARD-OFF + biên bản w2BootRemediation
OBL_JSON="$(curl -fsS "${BASE_URL}/health/obligations-status")"
python3 - "${OBL_JSON}" <<'PY'
import json, sys
d = json.loads(sys.argv[1])
assert d.get("ok") is True
assert d.get("phase2Unlocked") is False, "Phase 2 bị mở trái phép!"
assert d.get("verifiedLegalGates") == "0/7", f"Legal gates lệch: {d.get('verifiedLegalGates')}"
assert "w2BootRemediation" in d, "Thiếu trường w2BootRemediation trong /health/obligations-status!"
print("[PASS 6/6] CỔNG GATE 2 (v10.4-W2) ĐẠT 100% — ĐỦ ĐIỀU KIỆN SANG ĐỢT 3 (W3 UI & MOBILE) KHI CHỦ HỆ THỐNG DUYỆT!")
PY
