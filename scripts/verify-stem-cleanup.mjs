// Kiểm chứng sau khi dọn khối đề chung (chỉ đọc).
// - Câu nguồn đã dọn: lời giải còn nguyên nội dung riêng, không còn khối.
// - Câu trong nhóm: shared_stem_tex giữ nguyên (không đụng).
// - Follow-up 08/12 (đã làm): nhóm 21–25/26–30 KTTTL5 đã gắn đề chung +
//   dọn; nhóm L2 78–80 (remap 88–90) đã điền + dọn; 3 khối lệch dấu */**
//   đã chuẩn hoá + dọn.
// - Còn lại (đã biết, không phải nhóm mới): L3 Câu 15 (đoạn 18–20 đặt
//   sớm) và L3 Câu 56 / bank #831 (tiêu đề không có khoảng câu, lỗi A2
//   kiểm toán VACT, chờ Alpha quyết).
import { Database } from "bun:sqlite";

const db = new Database("/app/app.db", { readonly: true });
const q = (sql, ...args) => db.query(sql).all(...args);
const get = (sql, ...args) => db.query(sql).get(...args);

let pass = 0;
let fail = 0;
function check(name, ok, detail = "") {
  if (ok) { pass += 1; console.log(`PASS: ${name}`); }
  else { fail += 1; console.log(`FAIL: ${name} ${detail}`); }
}

// 1. Câu 71 KTTTL5 (lib 2337, bank #322): hết khối, còn "Chọn D." + lời giải log.
for (const [table, id] of [["library_exam_questions", 2337], ["bank_questions", 322]]) {
  const r = get(`SELECT explanation_tex, shared_stem_tex FROM ${table} WHERE id = ?`, id);
  check(`${table} ${id} (Câu 71): không còn "Dựa vào"`, !(r.explanation_tex ?? "").includes("Dựa vào"));
  check(`${table} ${id} (Câu 71): không còn đề chung 72–74`, !(r.explanation_tex ?? "").includes("Cho hàm số $y = x^3 + x^2 + mx + 1$"));
  check(`${table} ${id} (Câu 71): còn "Chọn D."`, (r.explanation_tex ?? "").includes("Chọn D."));
  check(`${table} ${id} (Câu 71): còn lời giải log`, (r.explanation_tex ?? "").includes("log_{"));
  check(`${table} ${id} (Câu 71): shared_stem_tex rỗng (câu đứng riêng)`, (r.shared_stem_tex ?? "") === "");
}
// 2. Câu 72/73/74: shared_stem_tex giữ nguyên.
const STEM7274 = "Cho hàm số $y = x^3 + x^2 + mx + 1$.";
for (const [table, id, pos] of [["library_exam_questions", 2338, 72], ["library_exam_questions", 2339, 73], ["library_exam_questions", 2340, 74], ["bank_questions", 323, 72], ["bank_questions", 324, 73], ["bank_questions", 325, 74]]) {
  const r = get(`SELECT shared_stem_tex FROM ${table} WHERE id = ?`, id);
  check(`${table} ${id} (Câu ${pos}): shared_stem_tex giữ nguyên`, (r.shared_stem_tex ?? "") === STEM7274);
}
// 3. Câu 74 (lib 2340, bank #325): hết khối 75–76, còn "Chọn A." + lời giải.
const STEM7576 = "Lớp $10\\text{Bhp}$ có $18$ học sinh tham gia câu lạc bộ bóng đá và $15$ học sinh tham gia câu lạc bộ bóng rổ. Biết rằng có $10$ học sinh tham gia cả hai câu lạc bộ trên.";
for (const [table, id] of [["library_exam_questions", 2340], ["bank_questions", 325]]) {
  const r = get(`SELECT explanation_tex FROM ${table} WHERE id = ?`, id);
  check(`${table} ${id} (Câu 74): không còn "Dựa vào"`, !(r.explanation_tex ?? "").includes("Dựa vào"));
  check(`${table} ${id} (Câu 74): không còn đề chung 75–76`, !(r.explanation_tex ?? "").includes("câu lạc bộ bóng đá"));
  check(`${table} ${id} (Câu 74): còn "Chọn A."`, (r.explanation_tex ?? "").includes("Chọn A."));
}
// 4. Câu 75/76: shared_stem_tex giữ nguyên.
for (const [table, id, pos] of [["library_exam_questions", 2341, 75], ["library_exam_questions", 2342, 76], ["bank_questions", 326, 75], ["bank_questions", 327, 76]]) {
  const r = get(`SELECT shared_stem_tex FROM ${table} WHERE id = ?`, id);
  check(`${table} ${id} (Câu ${pos}): shared_stem_tex giữ nguyên`, (r.shared_stem_tex ?? "") === STEM7576);
}
// 5. Câu 117 KTTTL5 (lib 2383, khối nằm giữa + "Chọn A." theo sau).
{
  const r = get("SELECT explanation_tex FROM library_exam_questions WHERE id = 2383");
  check("lib 2383 (Câu 117): không còn đề chung 118–120", !(r.explanation_tex ?? "").includes("Anh D hoạt động kinh doanh"));
  check("lib 2383 (Câu 117): còn \"Chọn A.\" ở cuối", (r.explanation_tex ?? "").trimEnd().endsWith("**Chọn A.**"));
  check("lib 2383 (Câu 117): không còn \"Dựa vào\"", !(r.explanation_tex ?? "").includes("Dựa vào"));
}
// 6. Nhóm 21–25 KTTTL5 (follow-up 08/12: đã gắn đề chung + dọn).
//    Câu 20 hết đoạn bia trong lời giải; Câu 21–25 có shared_stem_tex.
{
  const src = get("SELECT explanation_tex FROM library_exam_questions WHERE id = 2286");
  check("lib 2286 (Câu 20): không còn đoạn bia Văn Miếu trong lời giải", !(src.explanation_tex ?? "").includes("Bia đá đặt tại khu di tích"));
  const q21 = get("SELECT shared_stem_tex FROM library_exam_questions WHERE id = 2287");
  check("lib 2287 (Câu 21): shared_stem_tex là đoạn bia Văn Miếu", (q21.shared_stem_tex ?? "").startsWith("Bia đá đặt tại khu di tích Văn Miếu"));
  const src25 = get("SELECT explanation_tex FROM library_exam_questions WHERE id = 2291");
  check("lib 2291 (Câu 25): không còn đoạn 26–30 trong lời giải", !(src25.explanation_tex ?? "").includes("Tim tôi động một cái"));
  const q26 = get("SELECT shared_stem_tex FROM library_exam_questions WHERE id = 2292");
  check("lib 2292 (Câu 26): shared_stem_tex là đoạn \"Tim tôi động...\"", (q26.shared_stem_tex ?? "").startsWith("Tim tôi động một cái"));
}
// 7. Đếm toàn cục: còn bao nhiêu câu nguồn (lib) chứa khối đề chung khớp bản đồ?
//    Kỳ vọng chỉ còn 2, đều là trường hợp đã biết, không phải nhóm mới:
//    - lib 876 (L3 Câu 15): đoạn 18–20 đặt sớm (Câu 16–17 cũng dùng đoạn
//      đó) nên clean chỉ kiểm câu nguồn 17 không thấy — cần mở rộng tìm
//      lùi, để duyệt sau.
//    - lib 917 (L3 Câu 56) + bank #831: tiêu đề "trả lời câu hỏi" KHÔNG có
//      khoảng câu (nhóm Q57–58 mồ côi, lỗi A2 trong kiểm toán VACT) —
//      chờ Alpha quyết, không tự gắn.
{
  const rows = q("SELECT id FROM library_exam_questions WHERE explanation_tex LIKE '%Dựa vào thông tin dưới đây để trả lời%' OR explanation_tex LIKE '%Dựa vào dữ kiện dưới đây%' OR explanation_tex LIKE '%Dựa vào các thông tin%'");
  const ids = rows.map((r) => r.id).sort((a, b) => a - b);
  console.log(`\nCâu thư viện còn chứa dòng tiêu đề đề chung trong lời giải: ${ids.length} (id: ${ids.join(", ")})`);
  check("Chỉ còn 2 câu nguồn đã biết (876 L3-Q15, 917 L3-Q56/A2)", JSON.stringify(ids) === JSON.stringify([876, 917]));
  const brows = q("SELECT id FROM bank_questions WHERE explanation_tex LIKE '%Dựa vào thông tin dưới đây để trả lời%' OR explanation_tex LIKE '%Dựa vào dữ kiện dưới đây%' OR explanation_tex LIKE '%Dựa vào các thông tin%'");
  const bids = brows.map((r) => r.id).sort((a, b) => a - b);
  console.log(`Câu ngân hàng còn chứa dòng tiêu đề đề chung trong lời giải: ${bids.length} (id: ${bids.join(", ")})`);
  check("Chỉ còn 1 câu ngân hàng đã biết (831, bản sao của L3-Q56/A2)", JSON.stringify(bids) === JSON.stringify([831]));
}
// 8. Nhóm L2 78–80 (remap 88–90, follow-up 08/12): Câu 77 hết đoạn FTA,
//    Câu 78–80 có shared_stem_tex là đoạn hội nhập 2023.
{
  const src = get("SELECT explanation_tex FROM library_exam_questions WHERE id = 858");
  check("lib 858 (L2 Câu 77): không còn đoạn FTA 2023 trong lời giải", !(src.explanation_tex ?? "").includes("Hội nhập kinh tế quốc tế"));
  for (const [id, pos] of [[859, 78], [860, 79], [861, 80]]) {
    const r = get("SELECT shared_stem_tex FROM library_exam_questions WHERE id = ?", id);
    check(`lib ${id} (L2 Câu ${pos}): shared_stem_tex là đoạn hội nhập 2023`, (r.shared_stem_tex ?? "").startsWith("Năm 2023 đã chứng kiến nhiều cột mốc quan trọng"));
  }
}
// 9. 3 nhóm lệch dấu */** (follow-up 08/12): câu nguồn đã dọn sạch.
for (const [table, id, needle, label] of [
  ["library_exam_questions", 2848, "Giản đồ pha", "KTTTL4 103–105"],
  ["bank_questions", 185, "Giản đồ pha", "KTTTL4 103–105 (bank)"],
  ["library_exam_questions", 2854, "VO", "KTTTL4 109–111"],
  ["library_exam_questions", 2368, "thùng điện phân", "KTTTL5 103–105"],
]) {
  const r = get(`SELECT explanation_tex FROM ${table} WHERE id = ?`, id);
  check(`${table} ${id} (${label}): không còn đề chung trong lời giải`, !(r.explanation_tex ?? "").includes(needle));
}
console.log(`\nTổng: ${pass} PASS, ${fail} FAIL`);
if (fail) process.exit(1);
