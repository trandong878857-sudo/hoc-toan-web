// Sức khỏe câu hỏi (item health): câu tốt phải phân biệt được học
// sinh giỏi/yếu — học sinh điểm tổng cao làm đúng nhiều hơn. Đo bằng
// tương quan point-biserial giữa đúng/sai câu này và điểm tổng của
// học sinh. Đủ >= 30 lượt mà tương quan <= 0 thì gắn cờ: câu có thể
// sai đáp án, mơ hồ, hoặc quá dễ/quá khó tới mức không phân biệt.

export const ITEM_HEALTH_MIN_ATTEMPTS = 30;

export interface ItemAttemptSample {
  correct: boolean;
  /** Điểm tổng / tỉ lệ đúng chung của học sinh đó (thang tùy ý). */
  totalScore: number;
}

/**
 * Tương quan Pearson giữa biến nhị phân đúng/sai và điểm tổng
 * (point-biserial). Trả null khi không tính được (ít mẫu, một phía
 * không có biến thiên — vd mọi người đều đúng).
 */
export function pointBiserial(samples: ItemAttemptSample[]): number | null {
  const usable = samples.filter((sample) => Number.isFinite(sample.totalScore));
  if (usable.length < 2) return null;
  const n = usable.length;
  const meanX = usable.reduce((sum, s) => sum + (s.correct ? 1 : 0), 0) / n;
  const meanY = usable.reduce((sum, s) => sum + s.totalScore, 0) / n;
  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (const sample of usable) {
    const dx = (sample.correct ? 1 : 0) - meanX;
    const dy = sample.totalScore - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }
  if (varX <= 0 || varY <= 0) return null;
  return cov / Math.sqrt(varX * varY);
}

export interface ItemHealthAssessment {
  attempts: number;
  /** Tỉ lệ đúng (độ dễ thực nghiệm), null khi chưa có lượt. */
  pValue: number | null;
  correlation: number | null;
  status: "ok" | "flagged";
  reason: string;
}

/** Đánh giá một câu: gắn cờ khi >= 30 lượt và tương quan <= 0. */
export function assessItemHealth(samples: ItemAttemptSample[]): ItemHealthAssessment {
  const attempts = samples.length;
  const pValue = attempts
    ? samples.filter((sample) => sample.correct).length / attempts
    : null;
  const correlation = pointBiserial(samples);
  if (attempts >= ITEM_HEALTH_MIN_ATTEMPTS && correlation !== null && correlation <= 0) {
    return {
      attempts,
      pValue,
      correlation,
      status: "flagged",
      reason: `Tương quan point-biserial ${correlation.toFixed(3)} <= 0 sau ${attempts} lượt: học sinh điểm cao không làm đúng câu này nhiều hơn — kiểm tra đáp án/đề bài.`,
    };
  }
  return {
    attempts,
    pValue,
    correlation,
    status: "ok",
    reason: attempts < ITEM_HEALTH_MIN_ATTEMPTS
      ? `Chưa đủ ${ITEM_HEALTH_MIN_ATTEMPTS} lượt để kết luận (${attempts} lượt).`
      : correlation === null
        ? "Không tính được tương quan (thiếu biến thiên) — giữ nguyên trạng thái."
        : `Tương quan ${correlation.toFixed(3)} > 0 sau ${attempts} lượt.`,
  };
}

// ===== Hiệu chuẩn expected_time_ms + difficulty_level từ lượt thật =====
export interface CalibrationAttemptSample {
  correct: boolean;
  timeSpentMs: number;
  isRapidGuess?: boolean;
}
export interface ItemCalibrationInput {
  samples: CalibrationAttemptSample[];
  currentExpectedMs: number;
  originalLevel: number;
  irtB?: number | null;
}
export interface ItemCalibration {
  validAttempts: number;
  correctAttempts: number;
  passRate: number | null;
  medianCorrectMs: number | null;
  expectedTimeMs: number;
  difficultyLevel: number;
  calibrated: boolean;
  difficultySource: "irt_b" | "pass_rate" | "unchanged";
}
const clamp=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,v));
export function medianMs(values:number[]):number|null{
  const sorted=values.filter(v=>Number.isFinite(v)&&v>0).sort((a,b)=>a-b);
  if(!sorted.length)return null;
  const mid=Math.floor(sorted.length/2);
  return sorted.length%2?sorted[mid]!:((sorted[mid-1]!+sorted[mid]!)/2);
}
export function difficultyFromPassRate(passRate:number):number{
  if(passRate>=0.85)return 1;
  if(passRate>=0.60)return 2;
  if(passRate>=0.35)return 3;
  return 4;
}
export function difficultyFromIrtB(irtB:number):number{
  if(irtB<-1.0)return 1;
  if(irtB<0.2)return 2;
  if(irtB<1.2)return 3;
  return 4;
}
/** Chỉ dùng lượt không đoán nhanh và có thời gian > 0. Dưới 30 lượt
 * giữ nguyên; expected chỉ trượt khi >=10 lượt đúng; difficulty dịch
 * tối đa ±1 bậc so với level gốc. Hàm thuần, không chạm trường khác. */
export function calibrateExpectedTimeAndDifficulty(input:ItemCalibrationInput):ItemCalibration{
  const valid=input.samples.filter(s=>!s.isRapidGuess&&Number.isFinite(s.timeSpentMs)&&s.timeSpentMs>0);
  const correct=valid.filter(s=>s.correct);
  const originalLevel=clamp(Math.round(Number.isFinite(input.originalLevel)?input.originalLevel:2),1,4);
  const currentExpectedMs=Number.isFinite(input.currentExpectedMs)&&input.currentExpectedMs>0?input.currentExpectedMs:60000;
  const passRate=valid.length?correct.length/valid.length:null;
  const medianCorrectMs=correct.length>=10?medianMs(correct.map(s=>s.timeSpentMs)):null;
  if(valid.length<ITEM_HEALTH_MIN_ATTEMPTS){
    return {validAttempts:valid.length,correctAttempts:correct.length,passRate,medianCorrectMs,expectedTimeMs:currentExpectedMs,difficultyLevel:originalLevel,calibrated:false,difficultySource:"unchanged"};
  }
  const expectedTimeMs=medianCorrectMs===null?currentExpectedMs:clamp(Math.round(0.5*currentExpectedMs+0.5*medianCorrectMs),20000,300000);
  let rawDifficulty:number; let difficultySource:"irt_b"|"pass_rate";
  if(valid.length>=200&&input.irtB!==null&&input.irtB!==undefined&&Number.isFinite(input.irtB)){
    rawDifficulty=difficultyFromIrtB(input.irtB); difficultySource="irt_b";
  }else{
    rawDifficulty=difficultyFromPassRate(passRate??0); difficultySource="pass_rate";
  }
  const difficultyLevel=clamp(rawDifficulty,originalLevel-1,originalLevel+1);
  return {validAttempts:valid.length,correctAttempts:correct.length,passRate,medianCorrectMs,expectedTimeMs,difficultyLevel:clamp(difficultyLevel,1,4),calibrated:true,difficultySource};
}
