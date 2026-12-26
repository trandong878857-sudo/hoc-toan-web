#!/usr/bin/env bash
# ==============================================================================
# scripts/rollback_w2.sh — Kịch Bản Rollback Độc Lập Riêng Đợt 2 (v10.4-W2 -> v10.4-W1)
# Bảo toàn 100% toàn bộ khóa an ninh P0 của Đợt 1 (v10.4-W1) và Phase 2 HARD-OFF (v10.3)!
# Cách dùng:
#   sudo bash scripts/rollback_w2.sh                     # Hoàn tác dữ liệu từ 3 bảng audit W2 + quay code về v10.4-w1
#   sudo bash scripts/rollback_w2.sh --restore-snapshot  # Quay code về v10.4-w1 + khôi phục nguyên bản pre-w2-latest.db
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
TARGET_COMMIT="${W2_ROLLBACK_COMMIT:-b2638b37f78a4770236916920eadc9d7650d3927}"
RESTORE_SNAP=0
if [[ "${1:-}" == "--restore-snapshot" ]]; then
  RESTORE_SNAP=1
fi

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "[!] Hãy chạy bằng quyền root hoặc sudo: sudo bash $0" >&2
  exit 1
fi

echo "=== [Rollback-W2 1/4] Checkpoint WAL & Dừng container hoc-toan-app ==="
if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q '^hoc-toan-app$'; then
  docker exec hoc-toan-app bun -e "import { Database } from 'bun:sqlite'; const db = new Database('/app/app.db'); db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close();" || true
  docker stop hoc-toan-app
fi

echo "=== [Rollback-W2 2/4] Hoàn tác dữ liệu W2 về trạng thái W1 (giữ nguyên toàn bộ khóa P0 của W1) ==="
if [[ "${RESTORE_SNAP}" -eq 1 ]]; then
  SNAP="/var/backups/hghd-encrypted/pre-w2-latest.db"
  if [[ ! -f "${SNAP}" ]]; then
    echo "[!] Không tìm thấy ${SNAP} để khôi phục!" >&2
    exit 1
  fi
  cp -f "${SNAP}" "${REPO_DIR}/app.db"
  rm -f "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
  echo " -> Đã khôi phục bản chụp DB trước W2: ${SNAP}"
elif [[ -f "${REPO_DIR}/app.db" ]]; then
  python3 - "${REPO_DIR}/app.db" <<'PY'
import sqlite3, sys
con = sqlite3.connect(sys.argv[1])

# 1. Khôi phục các khóa học v1 đã lưu trữ trong course_archive_audit_w2
if con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='course_archive_audit_w2'").fetchone():
    c_cols = [r[1] for r in con.execute("PRAGMA table_info(courses)").fetchall()]
    rows = con.execute("SELECT course_id, prev_status, prev_storefront_shelf FROM course_archive_audit_w2").fetchall()
    for cid, p_status, p_shelf in rows:
        if "admin_unpublished" in c_cols:
            con.execute(
                "UPDATE courses SET status = ?, storefront_shelf = ?, admin_unpublished = 0 WHERE id = ?",
                (p_status, p_shelf, cid),
            )
        else:
            con.execute(
                "UPDATE courses SET status = ?, storefront_shelf = ? WHERE id = ?",
                (p_status, p_shelf, cid),
            )
    con.execute("DELETE FROM course_archive_audit_w2")

# 2. Gắn lại các slot đề học kỳ đã tách khỏi Course 22 (nếu cần hoàn tác nguyên trạng W1)
if con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='w2_course22_unlinked_semester_exams_audit'").fetchone():
    rows = con.execute("""
      SELECT course_id, slot_number, variant_role, library_exam_id, generated_exam_id, share_link_id, title_override
        FROM w2_course22_unlinked_semester_exams_audit
       ORDER BY id ASC
    """).fetchall()
    if rows and con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='course_exam_items'").fetchone():
        cei_cols = [r[1] for r in con.execute("PRAGMA table_info(course_exam_items)").fetchall()]
        for cid, slot_no, v_role, lib_id, gen_id, share_id, t_over in rows:
            if "updated_at" in cei_cols and "created_at" in cei_cols:
                con.execute("""
                  INSERT OR IGNORE INTO course_exam_items
                    (course_id, slot_number, variant_role, library_exam_id, generated_exam_id, share_link_id, title_override, created_at, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, strftime('%s','now')*1000, strftime('%s','now')*1000)
                """, (cid, slot_no, v_role, lib_id, gen_id, share_id, t_over))
            else:
                con.execute("""
                  INSERT OR IGNORE INTO course_exam_items
                    (course_id, slot_number, variant_role, library_exam_id, generated_exam_id, share_link_id, title_override)
                  VALUES (?, ?, ?, ?, ?, ?, ?)
                """, (cid, slot_no, v_role, lib_id, gen_id, share_id, t_over))
    con.execute("DELETE FROM w2_course22_unlinked_semester_exams_audit")

# 3. Hoàn tác lịch sử đổi nhãn / tên đề trong w2_library_exam_relabel_audit theo thứ tự LIFO
if con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='w2_library_exam_relabel_audit'").fetchone():
    lib_cols = [r[1] for r in con.execute("PRAGMA table_info(library_exams)").fetchall()]
    has_grade = "inferred_grade" in lib_cols
    rows = con.execute("""
      SELECT exam_id, prev_title, prev_exam_type, prev_inferred_grade, reason
        FROM w2_library_exam_relabel_audit
       ORDER BY id DESC
    """).fetchall()
    for eid, p_title, p_type, p_grade, reason in rows:
        if reason == "draft_short_vact_under_10q":
            con.execute("UPDATE library_exams SET status = 'published' WHERE id = ?", (eid,))
        elif has_grade:
            con.execute(
                "UPDATE library_exams SET title = ?, exam_type = ?, inferred_grade = ? WHERE id = ?",
                (p_title, p_type, p_grade or "", eid),
            )
        else:
            con.execute(
                "UPDATE library_exams SET title = ?, exam_type = ? WHERE id = ?",
                (p_title, p_type, eid),
            )
    con.execute("DELETE FROM w2_library_exam_relabel_audit")

con.commit()
con.close()
print(" -> Đã hoàn tác sạch 3 sổ kiểm toán dữ liệu W2 (bảo toàn 100% khóa an ninh W1 & v10.3).")
PY
fi

if [[ -f "${REPO_DIR}/app.db" ]]; then
  touch "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
  chown 10001:10001 "${REPO_DIR}/app.db" "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
  chmod 600 "${REPO_DIR}/app.db" "${REPO_DIR}/app.db-wal" "${REPO_DIR}/app.db-shm"
fi

echo "=== [Rollback-W2 3/4] Quay mã nguồn về mốc v10.4-w1 (${TARGET_COMMIT}) & Build lại ==="
cd "${REPO_DIR}"
git checkout "${TARGET_COMMIT}"
if command -v docker >/dev/null 2>&1; then
  docker compose build
  docker compose up -d
fi

echo "=== [Rollback-W2 4/4] Kiểm tra lại Cổng Gate 1 (verify_w1_gate1.sh) sau khi Rollback W2 ==="
bash "${REPO_DIR}/scripts/verify_w1_gate1.sh"
echo "=== ĐÃ ROLLBACK ĐỘC LẬP ĐỢT 2 (v10.4-W2) VỀ v10.4-W1 (${TARGET_COMMIT}) THÀNH CÔNG! ==="
