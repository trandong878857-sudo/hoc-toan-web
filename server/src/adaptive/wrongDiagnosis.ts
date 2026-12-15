// Chẩn đoán lỗi sai cho 3 dạng thức (MC / Đúng-Sai / Trả lời ngắn).
// Lưu tương thích ngược trong question_adaptive_meta.distractor_reasons_json:
// bản ghi cũ {option, reason, misconception} vẫn đọc được; bản ghi mới
// thêm questionType/errorCode/hint/statementIndex/commonWrongAnswer.
export type DiagnosisQuestionType = "multiple_choice" | "true_false" | "short_answer" | "essay";
export interface WrongDiagnosisEntry {
  option: string;
  reason: string;
  misconception?: string;
  questionType?: DiagnosisQuestionType;
  errorCode?: string;
  hint?: string;
  statementIndex?: number;
  commonWrongAnswer?: string;
}
export interface WrongDiagnosis {
  questionType: DiagnosisQuestionType;
  title: string;
  reason: string;
  misconception: string;
  hint: string;
  errorCode: string;
  wrongStatements: Array<{ index: number; letter: string; submitted: string; expected: string; reason: string }>;
}
const clean=(v:unknown)=>typeof v==="string"?v.trim():"";
export function parseWrongDiagnoses(json:string|null|undefined):WrongDiagnosisEntry[]{
  if(!json)return[];
  try{
    const parsed:unknown=JSON.parse(json);
    if(!Array.isArray(parsed))return[];
    const out:WrongDiagnosisEntry[]=[];
    for(const item of parsed){
      if(!item||typeof item!=="object")continue;
      const r=item as Record<string,unknown>;
      const option=clean(r.option), reason=clean(r.reason);
      if(!option||!reason)continue;
      const entry:WrongDiagnosisEntry={option,reason};
      if(clean(r.misconception))entry.misconception=clean(r.misconception);
      if(["multiple_choice","true_false","short_answer","essay"].includes(clean(r.questionType)))entry.questionType=clean(r.questionType) as DiagnosisQuestionType;
      if(clean(r.errorCode))entry.errorCode=clean(r.errorCode);
      if(clean(r.hint))entry.hint=clean(r.hint);
      if(Number.isInteger(r.statementIndex))entry.statementIndex=r.statementIndex as number;
      if(clean(r.commonWrongAnswer))entry.commonWrongAnswer=clean(r.commonWrongAnswer);
      out.push(entry);
    }
    return out;
  }catch{return[];}
}
export function normalizeShortAnswer(value:string|null|undefined):string{
  return (value??"").trim().replace(/\$/g,"").replace(/\s+/g,"").replace(/,/g,".").replace(/−/g,"-").toLocaleLowerCase("vi");
}
export function parseShortNumber(value:string|null|undefined):number|null{
  const text=normalizeShortAnswer(value).replace(/[^0-9eE+\-./]/g,"");
  if(!text)return null;
  if(text.includes("/")){
    const [a,b]=text.split("/").map(Number);
    return Number.isFinite(a)&&Number.isFinite(b)&&b!==0?a!/b!:null;
  }
  const n=Number(text);
  return Number.isFinite(n)?n:null;
}
export function trueFalsePattern(value:string|null|undefined):string[]{
  const text=(value??"").toLocaleUpperCase("vi").replace(/Đ/g,"D");
  return [...text].filter(c=>c==="D"||c==="S").slice(0,4).map(c=>c==="D"?"Đ":"S");
}
function entryDiagnosis(type:DiagnosisQuestionType,title:string,entry:WrongDiagnosisEntry|undefined,fallbackReason:string,fallbackCode:string):WrongDiagnosis{
  return {questionType:type,title,reason:entry?.reason??fallbackReason,misconception:entry?.misconception??"",hint:entry?.hint??"",errorCode:entry?.errorCode??fallbackCode,wrongStatements:[]};
}
export function diagnoseWrongAnswer(input:{
  questionType?:DiagnosisQuestionType|string|null;
  selectedOption?:string|null;
  correctAnswer?:string|null;
  diagnoses?:WrongDiagnosisEntry[];
  distractorReasonsJson?:string|null;
}):WrongDiagnosis|null{
  const type=(input.questionType??"multiple_choice") as DiagnosisQuestionType;
  const entries=input.diagnoses??parseWrongDiagnoses(input.distractorReasonsJson);
  const selected=(input.selectedOption??"").trim();
  if(type==="multiple_choice"){
    if(!selected)return entryDiagnosis(type,"Chưa chọn phương án",undefined,"Em chưa chọn đáp án. Hãy đọc lại đề, loại trừ từng phương án rồi chọn phương án còn lại.","blank");
    const entry=entries.find(e=>e.option.trim().toLocaleUpperCase("vi")===selected.toLocaleUpperCase("vi"));
    return entryDiagnosis(type,`Vì sao phương án ${selected.toLocaleUpperCase("vi")} dễ nhầm?`,entry,"Phương án em chọn chưa khớp điều kiện của đề. Hãy đối chiếu từng bước biến đổi với đáp án đúng và kiểm tra điều kiện xác định/dấu.","wrong_option");
  }
  if(type==="true_false"){
    const submitted=trueFalsePattern(selected), expected=trueFalsePattern(input.correctAnswer);
    if(expected.length<4)return entryDiagnosis(type,"Chẩn đoán từng ý Đúng/Sai",undefined,"Hãy xét riêng từng ý a, b, c, d; mỗi ý cần một căn cứ độc lập, không suy ý sau từ ý trước.","true_false");
    const wrongStatements=expected.flatMap((exp,index)=>{
      const sub=submitted[index]??"";
      if(sub===exp)return[];
      const letter="abcd"[index]!;
      const entry=entries.find(e=>e.statementIndex===index||e.option.trim().toLocaleLowerCase("vi")===letter||e.option.trim().toLocaleLowerCase("vi")===`tf:${letter}`);
      return [{index,letter,submitted:sub||"chưa chọn",expected:exp,reason:entry?.reason??`Ý ${letter} phải là ${exp}. Hãy kiểm tra riêng mệnh đề này bằng định nghĩa/công thức gốc.`}];
    });
    if(!wrongStatements.length)return null;
    const first=entries.find(e=>wrongStatements.some(w=>e.statementIndex===w.index||e.option.toLocaleLowerCase("vi").endsWith(w.letter)));
    return {questionType:type,title:`Sai ${wrongStatements.length} ý: ${wrongStatements.map(w=>w.letter).join(", ")}`,reason:wrongStatements.map(w=>`${w.letter}) ${w.reason}`).join("\n"),misconception:first?.misconception??"",hint:first?.hint??"Xét từng ý độc lập và ghi căn cứ ngắn cho mỗi ý trước khi chọn Đ/S.",errorCode:first?.errorCode??"true_false_statement",wrongStatements};
  }
  if(type==="short_answer"){
    if(!selected)return entryDiagnosis(type,"Chưa điền đáp số",undefined,"Em chưa điền đáp số. Hãy viết kết quả cuối cùng, kiểm tra đơn vị và dấu trước khi nộp.","blank");
    const normalized=normalizeShortAnswer(selected);
    const exact=entries.find(e=>normalizeShortAnswer(e.commonWrongAnswer??e.option)===normalized);
    if(exact)return entryDiagnosis(type,"Đáp số này thường do lỗi quen thuộc",exact,"","common_wrong_answer");
    const got=parseShortNumber(selected), want=parseShortNumber(input.correctAnswer);
    let code="short_answer_value", reason="Đáp số chưa khớp. Hãy kiểm tra lại bước biến đổi cuối, điều kiện, đơn vị và cách làm tròn.";
    if(got!==null&&want!==null){
      if(want!==0&&Math.abs(got+want)<1e-9){code="sign";reason="Đáp số của em trái dấu với đáp án đúng — khả năng cao sai dấu khi chuyển vế, khai căn hoặc tính tích/thương.";}
      else if(want!==0&&Math.abs(Math.abs(got/want)-2)<1e-9){code="factor_2";reason="Đáp số lệch đúng hệ số 2 — kiểm tra công thức có thừa/thiếu một nửa, đường kính/bán kính hoặc đếm trùng hai lần.";}
      else if(want!==0&&Math.abs(Math.abs(got/want)-10)<1e-9||want!==0&&Math.abs(Math.abs(got/want)-0.1)<1e-9){code="decimal_place";reason="Đáp số lệch hệ số 10 — kiểm tra dấu phẩy thập phân, đổi đơn vị và phần trăm.";}
      else if(Math.abs(Math.abs(got-want)-1)<1e-9){code="off_by_one";reason="Đáp số lệch đúng 1 — kiểm tra điểm đầu/cuối, số phần tử, làm tròn lên/xuống hoặc điều kiện nguyên.";}
      else if(got!==0&&want!==0&&Math.abs(got*want-1)<1e-9){code="reciprocal";reason="Đáp số là nghịch đảo của đáp án đúng — kiểm tra em đã đảo tử/mẫu hoặc tỉ số cần tính.";}
    }
    const byCode=entries.find(e=>e.errorCode===code||e.option.trim().toLocaleLowerCase("vi")===`sa:${code}`);
    return entryDiagnosis(type,"Chẩn đoán đáp số trả lời ngắn",byCode,reason,code);
  }
  return null;
}
export function validateDiagnosisEntries(input:{
  questionType:DiagnosisQuestionType;
  entries:WrongDiagnosisEntry[];
  options?:string[];
  correctAnswer?:string|null;
}):{ok:boolean;errors:string[]}{
  const errors:string[]=[]; const {entries}=input;
  if(!entries.length)errors.push("thiếu diagnoses");
  const seen=new Set<string>();
  for(const e of entries){
    if(!e.option.trim()||!e.reason.trim())errors.push("entry thiếu option/reason");
    const key=`${e.option}|${e.statementIndex??""}|${e.commonWrongAnswer??""}`.toLocaleLowerCase("vi");
    if(seen.has(key))errors.push(`trùng entry ${e.option}`); seen.add(key);
    if(e.reason.length>1200)errors.push(`reason quá dài ở ${e.option}`);
  }
  if(input.questionType==="multiple_choice"){
    const correct=(input.correctAnswer??"").trim().toLocaleUpperCase("vi");
    const opts=(input.options??[]).map((_,i)=>String.fromCharCode(65+i));
    for(const opt of opts.filter(o=>o!==correct)){
      if(!entries.some(e=>e.option.trim().toLocaleUpperCase("vi")===opt))errors.push(`thiếu chẩn đoán phương án ${opt}`);
    }
    if(correct&&entries.some(e=>e.option.trim().toLocaleUpperCase("vi")===correct))errors.push("không chẩn đoán phương án đúng");
  }
  if(input.questionType==="true_false"){
    for(let i=0;i<4;i++)if(!entries.some(e=>e.statementIndex===i||e.option.trim().toLocaleLowerCase("vi")==="abcd"[i]))errors.push(`thiếu chẩn đoán ý ${"abcd"[i]}`);
  }
  if(input.questionType==="short_answer"){
    if(!entries.some(e=>e.commonWrongAnswer||e.errorCode))errors.push("TLN cần commonWrongAnswer hoặc errorCode");
  }
  return {ok:errors.length===0,errors:[...new Set(errors)]};
}
export interface ShortAnswerQueueCandidate{questionType:string;wrongCount:number;examType?:string;needsDistractor?:boolean;needsFormula?:boolean;questionId:number}
export function selectShortAnswerDiagnosisQueue<T extends ShortAnswerQueueCandidate>(candidates:T[],limit=8):T[]{
  const cap=Math.max(0,Math.min(8,Math.floor(limit)));
  const priority=new Set(["GK2","HK2","V-ACT","ĐGNL"]);
  return candidates.filter(c=>c.questionType==="short_answer"&&(c.needsDistractor||c.needsFormula))
    .sort((a,b)=>(priority.has((a.examType??"").trim().toLocaleUpperCase("vi"))?0:1)-(priority.has((b.examType??"").trim().toLocaleUpperCase("vi"))?0:1)||b.wrongCount-a.wrongCount||a.questionId-b.questionId)
    .slice(0,cap);
}
export function buildDiagnosisPrompt(question:{questionType:DiagnosisQuestionType;promptTex:string;options:string[];answerTex:string;explanationTex?:string;grade?:string;lesson?:string}):string{
  const optionLines=question.options.map((o,i)=>`${question.questionType==="true_false"?"abcd"[i]:String.fromCharCode(65+i)}. ${o}`).join("\n");
  const shape=question.questionType==="multiple_choice"
    ? "diagnoses: mỗi phương án SAI một mục {option:'A'|'B'|'C'|'D',reason,misconception,hint,errorCode}; không phân tích phương án đúng."
    : question.questionType==="true_false"
      ? "diagnoses: đủ 4 ý {option:'a'|'b'|'c'|'d',statementIndex:0..3,reason: vì sao học sinh dễ chọn ngược ý này,misconception,hint,errorCode}."
      : "diagnoses: các đáp số sai thường gặp {option: đáp số sai,commonWrongAnswer: đáp số sai,reason,misconception,hint,errorCode: sign|factor_2|decimal_place|off_by_one|reciprocal|unit|rounding|formula|condition}; tối đa 8 mục, không bịa đáp số vô lý.";
  return [
    "Bạn là chuyên gia phân tích lỗi sai Toán THPT Việt Nam. Chỉ phân tích lỗi tư duy, không sửa đề/đáp án.",
    question.grade?`Khối: ${question.grade}.`:"",question.lesson?`Bài học: ${question.lesson}.`:"",
    `Dạng thức: ${question.questionType}.`,`Đề bài (TeX):\n${question.promptTex}`,
    optionLines?`Phương án/ý:\n${optionLines}`:"",`Đáp án đúng (TeX): ${question.answerTex}`,
    question.explanationTex?`Lời giải sẵn có (TeX):\n${question.explanationTex}`:"",
    `Trả về diagnoses + formulaSummaryTex. ${shape}`,
    "formulaSummaryTex: công thức cốt lõi dạng TeX ngắn 1-3 dòng, rỗng nếu không cần.",
  ].filter(Boolean).join("\n\n");
}
