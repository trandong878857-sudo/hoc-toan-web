-- Tệp chuẩn Hợp đồng v9.9: server/sql/canonical_bank_audit_v2.sql
-- PHẦN A: CHỨNG MINH BẤT BIẾN PHÂN HOẠCH (MỌI CỘT SAI LỆCH / CHỒNG CHÉO BẮT BUỘC = 0)
SELECT
  strftime('%Y-%m-%dT%H:%M:%SZ', 'now') AS snapshot_utc,
  strftime('%Y-%m-%d %H:%M:%S+07:00', 'now', '+7 hours') AS snapshot_vn,
  COUNT(*) AS total_rows,
  SUM(CASE WHEN (grade='Lớp 12') + (grade='Lớp 11') + (grade='Lớp 10') + (grade='Ôn thi ĐGNL') != 1
           THEN 1 ELSE 0 END) AS unmapped_or_overlap_grade,
  SUM(CASE WHEN (question_type='multiple_choice') + (question_type='short_answer') +
                (question_type='essay') + (question_type='true_false') != 1
           THEN 1 ELSE 0 END) AS unmapped_or_overlap_type,
  SUM(CASE WHEN (visibility='public') + (visibility='private') +
                (visibility='enrolled') + (visibility='public_free') != 1
           THEN 1 ELSE 0 END) AS unmapped_or_overlap_visibility,
  SUM(CASE WHEN json_valid(tier_meta_json) = 0 THEN 1 ELSE 0 END) AS invalid_tier_json,
  SUM(CASE WHEN
    (instr(tier_code, '|TERM_EXAM|') > 0) + (instr(tier_code, '|SGK_BASIC|') > 0) +
    (instr(tier_code, '|THPT_7PLUS|') > 0) + (instr(tier_code, '|SGK_ADV|') > 0) +
    (instr(tier_code, '|THPT_85PLUS|') > 0) + (instr(tier_code, '|VACT_20|') > 0) != 1
  THEN 1 ELSE 0 END) AS multi_label_tier_overlap,
  SUM(CASE WHEN
    (audit_count = 2 AND json_extract(tier_meta_json, '$.audit_round2_status') = 'PASS') +
    (audit_count = 2 AND json_extract(tier_meta_json, '$.audit_round2_status') = 'PASS_AUTOFIXED') +
    (audit_count = 1 AND json_extract(tier_meta_json, '$.audit_round2_status') = 'FLAGGED_P0') +
    (audit_count = 1 AND json_extract(tier_meta_json, '$.audit_round2_status') = 'FLAGGED_P1') != 1
  THEN 1 ELSE 0 END) AS unmapped_or_inconsistent_audit
FROM bank_questions;

-- PHẦN B: BẢNG PHÂN RÃ NGUYÊN TỬ THUẦN TÚY BẰNG GROUP BY (0 DÙNG CASE/LIKE):
SELECT '1_GRADE' AS dim, grade AS bucket, COUNT(*) AS cnt FROM bank_questions GROUP BY grade
UNION ALL
SELECT '2_QUESTION_TYPE', question_type, COUNT(*) FROM bank_questions GROUP BY question_type
UNION ALL
SELECT '3_VISIBILITY', visibility, COUNT(*) FROM bank_questions GROUP BY visibility
UNION ALL
SELECT '4_AUDIT_ROUND2_STATUS',
       audit_count || ':' || COALESCE(json_extract(tier_meta_json, '$.audit_round2_status'), 'NULL'),
       COUNT(*)
  FROM bank_questions
 GROUP BY audit_count, json_extract(tier_meta_json, '$.audit_round2_status')
UNION ALL
SELECT '5_TRACK_TIER',
       COALESCE(json_extract(tier_meta_json, '$.track_tier'), 'NULL'),
       COUNT(*)
  FROM bank_questions
 GROUP BY json_extract(tier_meta_json, '$.track_tier')
ORDER BY 1, 3 DESC;
