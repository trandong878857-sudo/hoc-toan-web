// Nhập gói Gemini bổ sung gắn thẻ. Chỉ điền trường trống; mức khó chỉ đối chiếu.
// bun run scripts/import-tagging-package.ts --in=tags-0001.jsonl [--dry-run]
import { Database } from "bun:sqlite";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { knowledgeSeedNodes } from "../server/src/adaptive/seedKnowledge";
const input = process.argv.find(a=>a.startsWith("--in="))?.split("=").slice(1).join("=");
if(!input){console.error("Thiếu --in=<file|thư mục>");process.exit(2)}
const dryRun=process.argv.includes("--dry-run");
const files=statSync(input).isDirectory()?readdirSync(input).filter(f=>f.endsWith(".jsonl")).sort().map(f=>join(input,f)):[input];
const db=new Database(process.env.APP_DB_PATH||"./app.db");
db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;");
const validCodes=new Set(knowledgeSeedNodes().map(n=>n.code));
let scanned=0,valid=0,updated=0,skippedBenchmark=0,difficultyMismatch=0,answerSolutionProposals=0;
const errors:any[]=[];
for(const file of files){
 const lines=readFileSync(file,"utf8").split(/\r?\n/).filter(l=>l.trim());
 lines.forEach((line,index)=>{
  scanned++; let r:any; try{r=JSON.parse(line)}catch{errors.push({file,line:index+1,error:"JSON hỏng"});return}
  if(r.benchmark===true&&!process.argv.includes("--include-benchmark")){skippedBenchmark++;return}
  const source=String(r.questionSource??""),id=Number(r.questionId),key=`${source}:${id}`;
  if(!["bank","library","lesson"].includes(source)||!Number.isInteger(id)){errors.push({file,line:index+1,key,error:"định danh sai"});return}
  const meta=db.query("SELECT * FROM question_adaptive_meta WHERE question_source=? AND question_id=?").get(source,id) as any;
  if(!meta){errors.push({file,line:index+1,key,error:"không có metadata"});return}
  const codes=Array.isArray(r.knowledgeCodes)?r.knowledgeCodes.map(String):[];
  if(codes.length>3||codes.some(c=>!validCodes.has(c))){errors.push({file,line:index+1,key,error:`mã kiến thức sai: ${codes.join(",")}`});return}
  if(!Number.isInteger(r.difficultyLevel)||r.difficultyLevel<1||r.difficultyLevel>4){errors.push({file,line:index+1,key,error:"difficultyLevel phải 1-4"});return}
  valid++; if(r.difficultyLevel!==meta.difficulty_level)difficultyMismatch++;
  if(String(r.answer??"").trim()||String(r.solutionTex??"").trim())answerSolutionProposals++;
  if(dryRun){updated++;return}
  let changed=false;
  const existingCodes=(()=>{try{return JSON.parse(meta.knowledge_codes_json||"[]")}catch{return[]}})();
  if(!existingCodes.length&&codes.length){db.query("UPDATE question_adaptive_meta SET knowledge_codes_json=? WHERE id=?").run(JSON.stringify(codes),meta.id);changed=true}
  const formula=String(r.formulaSummaryTex??"").trim().slice(0,2000);
  if(!String(meta.formula_summary_tex??"").trim()&&formula){db.query("UPDATE question_adaptive_meta SET formula_summary_tex=? WHERE id=?").run(formula,meta.id);changed=true}
  if(source==="library"&&String(r.examPart??"").trim()){
    const q=db.query("SELECT section FROM library_exam_questions WHERE id=?").get(id) as any;
    if(q&&!String(q.section??"").trim()){db.query("UPDATE library_exam_questions SET section=? WHERE id=?").run(String(r.examPart).trim().slice(0,500),id);changed=true}
  }
  if(source==="bank"&&String(r.tags??"").trim()){
    const q=db.query("SELECT tags FROM bank_questions WHERE id=?").get(id) as any;
    if(q&&!String(q.tags??"").trim()){db.query("UPDATE bank_questions SET tags=? WHERE id=?").run(String(r.tags).trim().slice(0,1000),id);changed=true}
  }
  if(changed)updated++;
 });
}
db.close();
console.log(JSON.stringify({files:files.length,scanned,valid,updated,skippedBenchmark,difficultyMismatch,answerSolutionProposals,dryRun,errorCount:errors.length,errors:errors.slice(0,50)},null,2));
if(errors.length)process.exitCode=1;
