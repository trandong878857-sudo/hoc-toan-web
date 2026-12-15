// Xuất 11.606 câu thiếu mã kiến thức/công thức nền thành 2 gói Gemini bổ sung.
// APP_DB_PATH=/app/app.db bun run scripts/export-tagging-package.ts --out=/tmp/gan-the
import { Database } from "bun:sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { knowledgeSeedNodes } from "../server/src/adaptive/seedKnowledge";

const outDir = process.argv.find((a) => a.startsWith("--out="))?.split("=")[1] || "/tmp/gan-the-gemini";
const chunkSize = 200;
const db = new Database(process.env.APP_DB_PATH || "./app.db", { readonly: true });
const options = (json: string | null) => { try { const v = JSON.parse(json ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
const blank = (v: unknown) => !String(v ?? "").trim();
type Row = Record<string, any>;
const records: Row[] = [];
const needs = (r: Row, extra: Record<string, boolean> = {}) => ({
  knowledgeCodes: blank(r.knowledge_codes_json) || r.knowledge_codes_json === "[]",
  formulaSummaryTex: blank(r.formula_summary_tex),
  difficultyReview: true,
  ...extra,
});
for (const r of db.query(`SELECT b.*,m.knowledge_codes_json,m.difficulty_level,m.expected_time_ms,m.formula_summary_tex
 FROM bank_questions b JOIN question_adaptive_meta m ON m.question_source='bank' AND m.question_id=b.id
 WHERE m.knowledge_codes_json IN ('[]','') OR trim(coalesce(m.formula_summary_tex,''))='' ORDER BY b.id`).all() as Row[]) {
  records.push({ questionSource:"bank",questionId:r.id,questionType:r.question_type,grade:r.grade,lesson:r.lesson,level:r.level,
    sharedStemTex:r.shared_stem_tex,promptTex:r.prompt_tex,options:options(r.options_json),answerTex:r.answer_tex,
    explanationTex:r.explanation_tex,tags:r.tags,existingKnowledgeCodesJson:r.knowledge_codes_json,
    existingFormulaSummaryTex:r.formula_summary_tex,currentDifficultyLevel:r.difficulty_level,expectedTimeMs:r.expected_time_ms,
    needs:needs(r,{answer:blank(r.answer_tex),solutionTex:blank(r.explanation_tex),tags:blank(r.tags)}) });
}
for (const r of db.query(`SELECT q.*,e.title exam_title,e.exam_type,m.knowledge_codes_json,m.difficulty_level,m.expected_time_ms,m.formula_summary_tex
 FROM library_exam_questions q JOIN library_exams e ON e.id=q.exam_id
 JOIN question_adaptive_meta m ON m.question_source='library' AND m.question_id=q.id
 WHERE m.knowledge_codes_json IN ('[]','') OR trim(coalesce(m.formula_summary_tex,''))='' ORDER BY q.id`).all() as Row[]) {
  const isDdgt = /^DĐGVT\b/i.test(String(r.exam_title));
  records.push({ questionSource:"library",questionId:r.id,questionType:r.question_type,examId:r.exam_id,examTitle:r.exam_title,
    examType:r.exam_type,examGrade:isDdgt?"Lớp 12":null,isDdgt,position:r.position,section:r.section,bankQuestionId:r.bank_question_id,
    level:r.level,sharedStemTex:r.shared_stem_tex,promptTex:r.prompt_tex,options:options(r.options_json),answerTex:r.answer_tex,
    explanationTex:r.explanation_tex,notes:r.notes,existingKnowledgeCodesJson:r.knowledge_codes_json,
    existingFormulaSummaryTex:r.formula_summary_tex,currentDifficultyLevel:r.difficulty_level,expectedTimeMs:r.expected_time_ms,
    needs:needs(r,{examPart:blank(r.section),answer:blank(r.answer_tex),solutionTex:blank(r.explanation_tex)}) });
}
for (const r of db.query(`SELECT q.*,l.title lesson_title,c.grade,m.knowledge_codes_json,m.difficulty_level,m.expected_time_ms,m.formula_summary_tex
 FROM questions q JOIN lessons l ON l.id=q.lesson_id JOIN courses c ON c.id=l.course_id
 JOIN question_adaptive_meta m ON m.question_source='lesson' AND m.question_id=q.id
 WHERE m.knowledge_codes_json IN ('[]','') OR trim(coalesce(m.formula_summary_tex,''))='' ORDER BY q.id`).all() as Row[]) {
  records.push({ questionSource:"lesson",questionId:r.id,questionType:"multiple_choice",grade:r.grade,lesson:r.lesson_title,topic:r.topic,
    level:2,promptTex:r.prompt,options:[r.option_a,r.option_b,r.option_c,r.option_d],
    answerTex:String.fromCharCode(65+Math.max(0,Math.min(3,Number(r.correct_index)||0))),explanationTex:r.explanation,
    existingKnowledgeCodesJson:r.knowledge_codes_json,existingFormulaSummaryTex:r.formula_summary_tex,
    currentDifficultyLevel:r.difficulty_level,expectedTimeMs:r.expected_time_ms,needs:needs(r) });
}
db.close();
// Chia xen kẽ theo thứ tự ổn định để hai gói cân bằng nguồn/dạng thức.
const packages = [records.filter((_,i)=>i%2===0), records.filter((_,i)=>i%2===1)];
const benchmark = [records.find(r=>r.questionSource==="library"&&/^DĐGVT\b/i.test(String(r.examTitle)))!, records.find(r=>String(r.examType)==="V-ACT"||/ĐGNL|VACT/i.test(String(r.examTitle??r.lesson??"")))!]
  .map((r,i)=>({...r,benchmark:true,benchmarkId:`B${i+1}`}));
const codes = knowledgeSeedNodes().map(n=>({code:n.code,title:n.title,grade:n.grade,chapter:n.chapter,parentCode:n.parentCode}));
const summary:any[]=[];
packages.forEach((part,idx)=>{
  const dir=join(outDir,`gemini-${idx+1}`); mkdirSync(dir,{recursive:true});
  const chunks=[];
  for(let i=0;i<part.length;i+=chunkSize){
    const slice=part.slice(i,i+chunkSize).map(r=>({package:`gemini-${idx+1}`,benchmark:false,...r}));
    const name=`questions-${String(chunks.length+1).padStart(4,"0")}.jsonl`;
    writeFileSync(join(dir,name),slice.map(r=>JSON.stringify(r)).join("\n")+"\n");
    chunks.push({file:name,count:slice.length});
  }
  writeFileSync(join(dir,"benchmark-questions.jsonl"),benchmark.map(r=>JSON.stringify({package:`gemini-${idx+1}`,...r})).join("\n")+"\n");
  writeFileSync(join(dir,"knowledge-codes.json"),JSON.stringify(codes,null,2));
  const by=(key:string)=>Object.fromEntries([...new Set(part.map(r=>String(r[key])))].map(k=>[k,part.filter(r=>String(r[key])===k).length]));
  const manifest={package:`gemini-${idx+1}`,generatedAt:new Date().toISOString(),total:part.length,benchmark:benchmark.map(r=>`${r.questionSource}:${r.questionId}`),chunkSize,chunks,bySource:by("questionSource"),byType:by("questionType"),
    needs:{knowledgeCodes:part.filter(r=>r.needs.knowledgeCodes).length,formulaSummaryTex:part.filter(r=>r.needs.formulaSummaryTex).length,examPart:part.filter(r=>r.needs.examPart).length,answer:part.filter(r=>r.needs.answer).length,solutionTex:part.filter(r=>r.needs.solutionTex).length,tags:part.filter(r=>r.needs.tags).length}};
  writeFileSync(join(dir,"manifest.json"),JSON.stringify(manifest,null,2)); summary.push(manifest);
});
console.log(JSON.stringify({outDir,total:records.length,benchmark:benchmark.map(r=>`${r.questionSource}:${r.questionId}`),packages:summary.map(m=>({package:m.package,total:m.total,chunks:m.chunks.length,bySource:m.bySource,byType:m.byType,needs:m.needs}))},null,2));
