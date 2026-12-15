import {describe,expect,test} from "bun:test";
import {diagnoseWrongAnswer,parseWrongDiagnoses,selectShortAnswerDiagnosisQueue,validateDiagnosisEntries} from "./wrongDiagnosis";
describe("wrongDiagnosis",()=>{
  test("MC tương thích distractor cũ",()=>{
    const d=diagnoseWrongAnswer({questionType:"multiple_choice",selectedOption:"B",correctAnswer:"A",distractorReasonsJson:JSON.stringify([{option:"B",reason:"Quên đổi dấu",misconception:"dấu"}])});
    expect(d?.reason).toContain("Quên đổi dấu");
  });
  test("TF chỉ rõ ý sai và reason từng ý",()=>{
    const d=diagnoseWrongAnswer({questionType:"true_false",selectedOption:"Đ,S,S,Đ",correctAnswer:"Đ,Đ,S,S",diagnoses:[
      {option:"b",statementIndex:1,reason:"Ý b đúng vì đạo hàm dương."},
      {option:"d",statementIndex:3,reason:"Ý d sai vì thiếu điều kiện."},
    ]});
    expect(d?.wrongStatements.map(x=>x.letter)).toEqual(["b","d"]);
    expect(d?.reason).toContain("thiếu điều kiện");
  });
  test("TLN khớp đáp số sai quen thuộc và suy lỗi dấu/hệ số",()=>{
    expect(diagnoseWrongAnswer({questionType:"short_answer",selectedOption:"-5",correctAnswer:"5"})?.errorCode).toBe("sign");
    expect(diagnoseWrongAnswer({questionType:"short_answer",selectedOption:"10",correctAnswer:"5"})?.errorCode).toBe("factor_2");
    const d=diagnoseWrongAnswer({questionType:"short_answer",selectedOption:"3,5",correctAnswer:"7",diagnoses:[{option:"3.5",commonWrongAnswer:"3,5",reason:"Chia đôi thừa.",errorCode:"factor_2"}]});
    expect(d?.reason).toContain("Chia đôi");
  });
  test("validate đủ 3 dạng và hàng đợi TLN tối đa 8",()=>{
    expect(validateDiagnosisEntries({questionType:"multiple_choice",options:["1","2","3","4"],correctAnswer:"A",entries:["B","C","D"].map(option=>({option,reason:"x"}))}).ok).toBe(true);
    expect(validateDiagnosisEntries({questionType:"true_false",entries:[0,1,2].map(i=>({option:"abcd"[i]!,statementIndex:i,reason:"x"}))}).ok).toBe(false);
    const q=selectShortAnswerDiagnosisQueue(Array.from({length:20},(_,i)=>({questionType:"short_answer",questionId:i,wrongCount:i,needsDistractor:true})),20);
    expect(q.length).toBe(8); expect(q[0]?.questionId).toBe(19);
    expect(parseWrongDiagnoses("hỏng")).toEqual([]);
  });
});
