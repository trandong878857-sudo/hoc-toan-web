// Kiểm chứng tính năng đổi câu trong đề đã tạo (listSwapCandidates + swapExamQuestion).
// Chạy trong container: bun /tmp/verify-swap.mjs — thoát 1 nếu có lỗi.
// Toàn bộ dữ liệu kiểm thử ở phạm vi DEMO (demo: true) — không đụng dữ liệu thật.
// Dọn bằng các action delete (demo) ở cuối script.
import { Database } from "bun:sqlite";

const BASE = "http://localhost:3000/actions";
const db = new Database(process.env.APP_DB || "/app/app.db");
let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
}
async function call(action, args = {}) {
  const res = await fetch(BASE, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, args }) });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ...body };
}
const isErr = (r) => r.status !== 200 || Boolean(r.error);

// 0. Snapshot đề thật 821 + link thi (chỉ đọc)
const snap821 = JSON.stringify(db.query("SELECT geq.position, geq.bank_question_id AS qid, geq.option_order_json AS ord FROM generated_exam_questions geq JOIN generated_exams ge ON ge.id=geq.exam_id WHERE ge.version_code='821' ORDER BY geq.position").all());
const snapLink = JSON.stringify(db.query("SELECT id, exam_id, token, access_mode FROM exam_share_links").all());
const snapAttempts = db.query("SELECT COUNT(*) c FROM exam_attempts").get().c;
console.log("snapshot 821:", snap821);

// 1. Tạo dữ liệu Demo: 1 bài + 5 câu (3 MC M1 approved, 1 draft M1, 1 MC M2 approved)
const bl = await call("saveBankLesson", { demo: true, grade: "Lớp 10", chapter: "Chương kiểm thử đổi câu", title: "Bài kiểm thử đổi câu" });
check("1. saveBankLesson demo", bl.status === 200 && bl.data?.id > 0, JSON.stringify(bl.data ?? bl));
const mkQ = (n, level, status) => call("saveBankQuestion", { demo: true, grade: "Lớp 10", lesson: "Bài kiểm thử đổi câu", questionType: "multiple_choice", level, promptTex: `Tính $${n}+${n}$ bằng bao nhiêu? (câu thử đổi ${n})`, options: [`$${n}$`, `$${2 * n}$`, `$${3 * n}$`, `$${4 * n}$`], answerTex: "B", explanationTex: "Đáp án đúng là B.", tags: "KT-SWAP", status });
const q1 = await mkQ(1, 1, "approved");
const q2 = await mkQ(2, 1, "approved");
const q3 = await mkQ(3, 1, "approved");
const qDraft = await mkQ(4, 1, "draft");
const qL2 = await mkQ(5, 2, "approved");
check("1b. 5 câu demo đã tạo", [q1, q2, q3, qDraft, qL2].every((r) => r.status === 200 && r.data?.id > 0), JSON.stringify([q1, q2, q3, qDraft, qL2].map((r) => r.data?.id)));
const [id1, id2, id3, idDraft, idL2] = [q1, q2, q3, qDraft, qL2].map((r) => r.data?.id);

// 2. Ma trận demo 1 ô (MC M1 x1) + sinh đề
const m = await call("saveExamMatrix", { demo: true, title: "Ma trận kiểm thử đổi câu", grade: "Lớp 10", durationMinutes: 15, shuffleQuestions: false, shuffleOptions: true, rows: [{ lesson: "Bài kiểm thử đổi câu", questionType: "multiple_choice", level: 1, quantity: 1 }] });
check("2. saveExamMatrix demo", m.status === 200 && m.data?.id > 0, JSON.stringify(m.data ?? m));
const g = await call("generateExam", { demo: true, matrixId: m.data?.id, publish: false, versionCount: 1 });
check("2b. generateExam demo", g.status === 200 && g.data?.ok === true && (g.data?.id ?? 0) > 0, JSON.stringify(g.data ?? g));
const examId = g.data?.id ?? g.data?.ids?.[0];
const detail0 = await call("getGeneratedExam", { demo: true, id: examId });
const row0 = detail0.data?.questions?.[0];
check("2c. đề demo có đúng 1 câu, vị trí 1", detail0.status === 200 && detail0.data?.questions?.length === 1 && row0?.position === 1, JSON.stringify(row0 ?? detail0));
const genQId = row0?.id;
const inExamQ = row0?.bankQuestionId;

// 3. listSwapCandidates: đúng 2 ứng viên (2 câu M1 approved còn lại), loại draft + M2 + câu trong đề
const cands = await call("listSwapCandidates", { demo: true, examId, generatedQuestionId: genQId });
const candIds = (cands.data?.candidates ?? []).map((c) => c.id).sort((a, b) => a - b);
const expectIds = [id1, id2, id3].filter((id) => id !== inExamQ).sort((a, b) => a - b);
check("3. listSwapCandidates đúng 2 ứng viên", cands.status === 200 && cands.data?.totalCandidates === 2 && JSON.stringify(candIds) === JSON.stringify(expectIds), `total=${cands.data?.totalCandidates} ids=${JSON.stringify(candIds)} expect=${JSON.stringify(expectIds)}`);
check("3b. ứng viên đúng ô (bài+dạng+mức) + có đáp án", (cands.data?.candidates ?? []).every((c) => c.lesson === "Bài kiểm thử đổi câu" && c.questionType === "multiple_choice" && c.level === 1 && c.answerTex === "B" && c.promptTex.length > 0), JSON.stringify(cands.data?.candidates?.map((c) => c.id)));
check("3c. published=false", cands.data?.published === false);

// 4. Đổi sang ứng viên đầu tiên
const target = cands.data.candidates[0].id;
const sw = await call("swapExamQuestion", { demo: true, examId, generatedQuestionId: genQId, newBankQuestionId: target });
check("4. swapExamQuestion ok, giữ vị trí 1", sw.status === 200 && sw.data?.ok === true && sw.data?.position === 1 && sw.data?.newBankQuestionId === target, JSON.stringify(sw.data ?? sw));
const detail1 = await call("getGeneratedExam", { demo: true, id: examId });
const row1 = detail1.data?.questions?.[0];
check("4b. đề sau đổi: đúng 1 câu, vị trí 1, câu mới", row1?.position === 1 && row1?.bankQuestionId === target && row1?.id === genQId, JSON.stringify(row1 ?? detail1));
const ordAfter = JSON.parse(db.query("SELECT option_order_json AS o FROM generated_exam_questions WHERE id = ?").get(genQId).o);
check("4c. thứ tự phương án câu mới là hoán vị hợp lệ (ma trận trộn phương án)", Array.isArray(ordAfter) && ordAfter.length === 4 && JSON.stringify([...ordAfter].sort()) === "[0,1,2,3]", `order=${JSON.stringify(ordAfter)}`);

// 5. Đổi lại: câu cũ giờ thành ứng viên (đảo ngược được)
const cands2 = await call("listSwapCandidates", { demo: true, examId, generatedQuestionId: genQId });
check("5. sau đổi, câu cũ lại thành ứng viên", cands2.status === 200 && cands2.data?.totalCandidates === 2 && (cands2.data?.candidates ?? []).some((c) => c.id === inExamQ), `total=${cands2.data?.totalCandidates} ids=${JSON.stringify((cands2.data?.candidates ?? []).map((c) => c.id))}`);

// 6. Trường hợp chặn (phải lỗi)
const negL2 = await call("swapExamQuestion", { demo: true, examId, generatedQuestionId: genQId, newBankQuestionId: idL2 });
check("6a. đổi sang câu khác mức (M2) bị chặn", isErr(negL2), `status=${negL2.status} err=${negL2.error ?? ""}`);
const negDraft = await call("swapExamQuestion", { demo: true, examId, generatedQuestionId: genQId, newBankQuestionId: idDraft });
check("6b. đổi sang câu nháp bị chặn", isErr(negDraft), `status=${negDraft.status}`);
const negSelf = await call("swapExamQuestion", { demo: true, examId, generatedQuestionId: genQId, newBankQuestionId: target });
check("6c. đổi sang câu đã có trong đề bị chặn", isErr(negSelf), `status=${negSelf.status}`);
const negRow = await call("listSwapCandidates", { demo: true, examId, generatedQuestionId: 999999 });
check("6d. câu không thuộc đề bị chặn", isErr(negRow), `status=${negRow.status}`);
// Phạm vi Demo/Thật: gọi demo trên đề thật 821 phải lỗi
const realExamRow = db.query("SELECT geq.id FROM generated_exam_questions geq JOIN generated_exams ge ON ge.id=geq.exam_id WHERE ge.version_code='821' ORDER BY geq.position LIMIT 1").get();
const negScope = await call("listSwapCandidates", { demo: true, examId: 1, generatedQuestionId: realExamRow.id });
check("6e. gọi demo trên đề thật 821 bị chặn", isErr(negScope), `status=${negScope.status}`);
const negScope2 = await call("swapExamQuestion", { demo: true, examId: 1, generatedQuestionId: realExamRow.id, newBankQuestionId: target });
check("6f. đổi câu trên đề thật 821 ở phạm vi demo bị chặn", isErr(negScope2), `status=${negScope2.status}`);

// 6g. 100 ứng viên cùng bài+dạng+mức: tìm kiếm + phân trang + đổi ngẫu nhiên.
// Seed 1 = đúng câu thật trong ảnh thầy gửi (sin x = m, đáp án A); 2..50 chứa
// "sin", 51..100 chứa "cos"; cả 100 đều chứa "Phương trình lượng giác".
const seedIds = [];
const sinOpts = [`$-1 \\le m \\le 1.$`, `$m \\le 1.$`, `$m \\ge 1.$`, `$m \\ne 0.$`];
const mkSeed = (n, kind) => call("saveBankQuestion", { demo: true, grade: "Lớp 10", lesson: "Bài kiểm thử đổi câu", questionType: "multiple_choice", level: 1,
  promptTex: kind === "sin" && n === 1 ? "Điều kiện của tham số $m$ để phương trình $\\sin x = m$ có nghiệm là:"
    : kind === "sin" ? `Phương trình lượng giác ${n}: tìm $m$ để phương trình $\\sin x = ${n}$ có nghiệm?`
    : `Phương trình lượng giác ${n}: tìm $m$ để phương trình $\\cos x = ${n}$ có nghiệm?`,
  options: sinOpts, answerTex: n === 1 ? "A" : "B", explanationTex: n === 1 ? "Đáp án đúng là A." : "Đáp án đúng là B.", tags: "KT-SWAP-100", status: "approved" });
for (let n = 1; n <= 50; n++) { const r = await mkSeed(n, "sin"); if (r.status === 200 && r.data?.id > 0) seedIds.push(r.data.id); }
for (let n = 51; n <= 100; n++) { const r = await mkSeed(n, "cos"); if (r.status === 200 && r.data?.id > 0) seedIds.push(r.data.id); }
check("6g. seed đủ 100 câu demo cùng bài+dạng+mức", seedIds.length === 100, `seeded=${seedIds.length}`);
const sinIds = new Set(seedIds.slice(0, 50));
const page1 = await call("listSwapCandidates", { demo: true, examId, generatedQuestionId: genQId });
check("6h. mặc định chỉ trả 5 câu, tổng 102 (2 cũ + 100 mới)", page1.status === 200 && page1.data?.candidates?.length === 5 && page1.data?.totalCandidates === 102, `len=${page1.data?.candidates?.length} total=${page1.data?.totalCandidates}`);
const page1Ids = new Set((page1.data?.candidates ?? []).map((c) => c.id));
const page2 = await call("listSwapCandidates", { demo: true, examId, generatedQuestionId: genQId, limit: 5, offset: 5 });
const page2Ids = (page2.data?.candidates ?? []).map((c) => c.id);
check("6i. trang 2 (offset 5) trả 5 câu khác trang 1", page2.status === 200 && page2Ids.length === 5 && page2Ids.every((id) => !page1Ids.has(id)), `page2=${JSON.stringify(page2Ids)}`);
const sSin = await call("listSwapCandidates", { demo: true, examId, generatedQuestionId: genQId, search: "sin" });
check("6j. tìm 'sin' → 50", sSin.status === 200 && sSin.data?.totalCandidates === 50, `total=${sSin.data?.totalCandidates}`);
const sCos = await call("listSwapCandidates", { demo: true, examId, generatedQuestionId: genQId, search: "cos" });
check("6k. tìm 'cos' → 50", sCos.status === 200 && sCos.data?.totalCandidates === 50, `total=${sCos.data?.totalCandidates}`);
const sPhuong = await call("listSwapCandidates", { demo: true, examId, generatedQuestionId: genQId, search: "phuong" });
check("6l. tìm 'phuong' không dấu → 100", sPhuong.status === 200 && sPhuong.data?.totalCandidates === 100, `total=${sPhuong.data?.totalCandidates}`);
const sZzz = await call("listSwapCandidates", { demo: true, examId, generatedQuestionId: genQId, search: "zzz" });
check("6m. tìm 'zzz' → 0", sZzz.status === 200 && sZzz.data?.totalCandidates === 0 && (sZzz.data?.candidates ?? []).length === 0, `total=${sZzz.data?.totalCandidates}`);
const realSeed = await call("listSwapCandidates", { demo: true, examId, generatedQuestionId: genQId, search: "sin x = m" });
const realCand = (realSeed.data?.candidates ?? []).find((c) => c.promptTex.includes("Điều kiện của tham số"));
check("6n. câu thật trong ảnh thầy gửi có trong ứng viên, đủ đề + 4 phương án LaTeX", realSeed.status === 200 && Boolean(realCand) && realCand.options?.length === 4 && realCand.options[0] === "$-1 \\le m \\le 1.$" && realCand.answerTex === "A", JSON.stringify(realCand ?? realSeed.data));
const rnd = await call("swapRandomExamQuestion", { demo: true, examId, generatedQuestionId: genQId, search: "sin" });
check("6o. đổi ngẫu nhiên (lọc 'sin') đổi sang 1 câu trong nhóm sin", rnd.status === 200 && rnd.data?.ok === true && rnd.data?.position === 1 && sinIds.has(rnd.data?.newBankQuestionId), JSON.stringify(rnd.data ?? rnd));
const detailR = await call("getGeneratedExam", { demo: true, id: examId });
check("6p. đề sau đổi ngẫu nhiên: đúng 1 câu, vị trí 1, câu sin", detailR.data?.questions?.length === 1 && detailR.data?.questions?.[0]?.position === 1 && sinIds.has(detailR.data?.questions?.[0]?.bankQuestionId), JSON.stringify(detailR.data?.questions?.[0] ?? detailR));
const afterRnd = await call("listSwapCandidates", { demo: true, examId, generatedQuestionId: genQId });
check("6q. sau đổi ngẫu nhiên tổng ứng viên vẫn 102", afterRnd.status === 200 && afterRnd.data?.totalCandidates === 102, `total=${afterRnd.data?.totalCandidates}`);

// 7. Dọn dữ liệu demo bằng action
const delE = await call("deleteGeneratedExam", { demo: true, id: examId });
check("7. xóa đề demo", delE.status === 200, JSON.stringify(delE.data ?? delE));
const delM = await call("deleteExamMatrix", { demo: true, id: m.data?.id });
check("7b. xóa ma trận demo", delM.status === 200, JSON.stringify(delM.data ?? delM));
let delQok = true;
for (const id of [id1, id2, id3, idDraft, idL2, ...seedIds]) { const r = await call("deleteBankQuestion", { demo: true, id }); if (r.status !== 200) delQok = false; }
check("7c. xóa 5 câu demo + 100 câu seed", delQok);
const delL = await call("deleteBankLesson", { demo: true, id: bl.data?.id });
check("7d. xóa bài demo", delL.status === 200, JSON.stringify(delL.data ?? delL));
const leftQ = db.query("SELECT COUNT(*) c FROM bank_questions WHERE is_demo=1 AND lesson='Bài kiểm thử đổi câu'").get().c;
const leftE = db.query("SELECT COUNT(*) c FROM generated_exams WHERE is_demo=1 AND title='Ma trận kiểm thử đổi câu'").get().c;
check("7e. không còn dữ liệu demo kiểm thử", leftQ === 0 && leftE === 0, `leftQ=${leftQ} leftE=${leftE}`);

// 8. Đề thật 821 + link + attempts nguyên vẹn
const snap821b = JSON.stringify(db.query("SELECT geq.position, geq.bank_question_id AS qid, geq.option_order_json AS ord FROM generated_exam_questions geq JOIN generated_exams ge ON ge.id=geq.exam_id WHERE ge.version_code='821' ORDER BY geq.position").all());
const snapLinkB = JSON.stringify(db.query("SELECT id, exam_id, token, access_mode FROM exam_share_links").all());
const snapAttemptsB = db.query("SELECT COUNT(*) c FROM exam_attempts").get().c;
check("8. đề 821 nguyên vẹn", snap821b === snap821, snap821b);
check("8b. link thi nguyên vẹn", snapLinkB === snapLink, snapLinkB);
check("8c. attempts nguyên vẹn", snapAttemptsB === snapAttempts, `before=${snapAttempts} after=${snapAttemptsB}`);

console.log(failures === 0 ? "ALL VERIFY-SWAP CHECKS PASSED" : `${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
