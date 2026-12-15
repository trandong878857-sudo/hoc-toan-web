// Test sức khỏe câu hỏi. Chạy: bun test server/src/adaptive/itemHealth.test.ts
import { describe, expect, test } from "bun:test";
import { assessItemHealth, pointBiserial, type ItemAttemptSample } from "./itemHealth";

function samples(pairs: Array<[boolean, number]>): ItemAttemptSample[] {
  return pairs.map(([correct, totalScore]) => ({ correct, totalScore }));
}

describe("pointBiserial", () => {
  test("học sinh giỏi đúng, yếu sai -> tương quan dương mạnh", () => {
    const data = samples([
      [true, 9], [true, 8], [true, 10], [true, 7],
      [false, 3], [false, 2], [false, 4], [false, 1],
    ]);
    const r = pointBiserial(data);
    expect(r).not.toBeNull();
    expect(r as number).toBeGreaterThan(0.9);
  });

  test("đảo ngược -> tương quan âm", () => {
    const data = samples([
      [false, 9], [false, 8], [false, 10], [false, 7],
      [true, 3], [true, 2], [true, 4], [true, 1],
    ]);
    expect(pointBiserial(data) as number).toBeLessThan(-0.9);
  });

  test("không biến thiên -> null", () => {
    expect(pointBiserial(samples([[true, 5], [true, 6]]))).toBeNull();
    expect(pointBiserial(samples([[true, 5]]))).toBeNull();
    expect(pointBiserial([])).toBeNull();
  });
});

describe("assessItemHealth", () => {
  test(">= 30 lượt và tương quan <= 0 thì gắn cờ", () => {
    const data: ItemAttemptSample[] = [];
    for (let i = 0; i < 15; i += 1) data.push({ correct: false, totalScore: 8 + (i % 3) });
    for (let i = 0; i < 15; i += 1) data.push({ correct: true, totalScore: 2 + (i % 3) });
    const result = assessItemHealth(data);
    expect(result.status).toBe("flagged");
    expect(result.attempts).toBe(30);
    expect(result.pValue).toBeCloseTo(0.5, 10);
  });

  test("dưới 30 lượt thì chưa kết luận dù tương quan âm", () => {
    const data = samples([[false, 9], [true, 2], [false, 8], [true, 3]]);
    const result = assessItemHealth(data);
    expect(result.status).toBe("ok");
    expect(result.reason).toContain("Chưa đủ 30 lượt");
  });

  test("câu phân biệt tốt thì ok", () => {
    const data: ItemAttemptSample[] = [];
    for (let i = 0; i < 20; i += 1) data.push({ correct: true, totalScore: 7 + (i % 4) });
    for (let i = 0; i < 20; i += 1) data.push({ correct: false, totalScore: 2 + (i % 4) });
    expect(assessItemHealth(data).status).toBe("ok");
  });
});

import { calibrateExpectedTimeAndDifficulty } from "./itemHealth";
describe("calibrateExpectedTimeAndDifficulty",()=>{
  const mk=(n:number,correct:number,ms:number,rapid=0)=>[
    ...Array.from({length:correct},()=>({correct:true,timeSpentMs:ms})),
    ...Array.from({length:n-correct},()=>({correct:false,timeSpentMs:ms})),
    ...Array.from({length:rapid},()=>({correct:true,timeSpentMs:1000,isRapidGuess:true})),
    {correct:true,timeSpentMs:0},
  ];
  test("<30 lượt hợp lệ giữ nguyên, rapid/time=0 bị loại",()=>{
    const r=calibrateExpectedTimeAndDifficulty({samples:mk(29,29,10000,20),currentExpectedMs:60000,originalLevel:3});
    expect(r.validAttempts).toBe(29); expect(r.expectedTimeMs).toBe(60000); expect(r.difficultyLevel).toBe(3); expect(r.calibrated).toBe(false);
  });
  test(">=30 trượt median lượt đúng, kẹp thời gian và difficulty ±1",()=>{
    const r=calibrateExpectedTimeAndDifficulty({samples:mk(40,38,10000),currentExpectedMs:60000,originalLevel:3});
    expect(r.medianCorrectMs).toBe(10000); expect(r.expectedTimeMs).toBe(35000);
    expect(r.passRate).toBeCloseTo(0.95); expect(r.difficultyLevel).toBe(2); // raw 1, gốc 3 -> chỉ xuống 2
    const slow=calibrateExpectedTimeAndDifficulty({samples:mk(30,10,900000),currentExpectedMs:240000,originalLevel:1});
    expect(slow.expectedTimeMs).toBe(300000); expect(slow.difficultyLevel).toBe(2); // raw 4 -> chỉ lên 2
  });
  test("ít hơn 10 lượt đúng thì không trượt expected",()=>{
    const r=calibrateExpectedTimeAndDifficulty({samples:mk(30,9,10000),currentExpectedMs:60000,originalLevel:2});
    expect(r.expectedTimeMs).toBe(60000); expect(r.difficultyLevel).toBe(3);
  });
  test(">=200 lượt dùng irt_b và vẫn kẹp ±1",()=>{
    const r=calibrateExpectedTimeAndDifficulty({samples:mk(200,100,80000),currentExpectedMs:60000,originalLevel:2,irtB:1.5});
    expect(r.difficultySource).toBe("irt_b"); expect(r.difficultyLevel).toBe(3); expect(r.expectedTimeMs).toBe(70000);
    const easy=calibrateExpectedTimeAndDifficulty({samples:mk(200,100,80000),currentExpectedMs:60000,originalLevel:4,irtB:-1.5});
    expect(easy.difficultyLevel).toBe(3);
  });
});
