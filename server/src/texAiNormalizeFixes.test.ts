import { describe, expect, test } from "bun:test";
import { inflateRawSync } from "node:zlib";
import { aiPreprocessTexExam, type AiRunnerFn } from "./texAiPreprocess";
import { analyzeTexExam, extractTexExamCode, resolveTexJobFile, shuffleTexExam } from "./texShuffler";

/** Đọc các entry text trong file .docx (ZIP) để kiểm tra Equation.DSMT4 và 0 OMML */
function listZipEntries(zipBytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const out = new Map<string, Uint8Array>();
  let eocd = -1;
  for (let i = zipBytes.length - 22; i >= Math.max(0, zipBytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return out;
  const cdCount = view.getUint16(eocd + 10, true);
  let pos = view.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let i = 0; i < cdCount; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;
    const compMethod = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = dec.decode(zipBytes.subarray(pos + 46, pos + 46 + nameLen));
    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const rawData = zipBytes.subarray(dataStart, dataStart + compSize);
    const content = compMethod === 8 ? new Uint8Array(inflateRawSync(rawData)) : rawData;
    out.set(name, content);
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

const NON_STANDARD_TEX = `\\documentclass[12pt,a4paper]{article}
\\usepackage[utf8]{vietnam}
\\usepackage{amsmath,amssymb,tikz}
% SỞ GD&ĐT TÂY NINH — ĐỀ ÔN TẬP NHANH (Mã đề gốc: 709)
\\begin{document}
SỞ GD&ĐT TÂY NINH — ĐỀ ÔN TẬP NHANH (Mã đề gốc: 709)

Cho hàm số bậc ba $y = f(x) = x^3 - 3x + 2$ có đồ thị $(C)$ như hình vẽ bên dưới. Sử dụng đồ thị $(C)$ cho Bài 1 và Mục 2:
\\begin{tikzpicture}[scale=0.8]
  \\draw[->] (-2.5,0) -- (2.5,0) node[right] {$x$};
  \\draw[->] (0,-1.5) -- (0,4.5) node[above] {$y$};
  \\draw[thick,domain=-2:2,samples=40] plot (\\x, {(\\x)^3 - 3*(\\x) + 2});
\\end{tikzpicture}

Bài 1) Giá trị cực đại của hàm số $y = f(x)$ bằng bao nhiêu?
A. $0$
*B. $4$
C. $2$
D. $-2$

Mục 2/ Số giao điểm của đồ thị $(C)$ và đường thẳng $y = 2$ là:
A. $0$
B. $1$
C. $2$
D. $3$

3) Xét tính đúng sai của các mệnh đề sau về hàm số $g(x) = x^2 - 4x + 3$:
a) $g(0) = 3$
b) $g(1) = 5$
c) Đạo hàm $g'(x) = 2x - 4$
d) Giá trị nhỏ nhất của $g(x)$ trên $\\mathbb{R}$ bằng $-1$

Câu chốt điền đáp số ngắn: Tìm nghiệm của phương trình $4x + 1 = 0$ (viết dạng số thập phân).
\\end{document}`;

describe("Hạng mục 1 & 2: Mã đề gốc, TikZ ngữ liệu chung, tự chuyển full_normalize & xuất MathType DSMT4", () => {
  test("bắt đúng mã đề gốc '709' (không bắt nhầm 'g') và đồng bộ mã đề mới '101' thành 'Mã đề gốc: 101'", () => {
    const headerSamples: [string, string | null][] = [
      ["SỞ GD&ĐT TÂY NINH — ĐỀ ÔN TẬP NHANH (Mã đề gốc: 709)", "709"],
      ["Mã đề chính thức: 102", "102"],
      ["Mã đề số: 205", "205"],
      ["Mã đề minh họa: 301", "301"],
      ["Mã đề 408", "408"],
      ["MĐ: 709", "709"],
      ["Mã đề gốc: 709A", "709A"],
      ["Mã đề gốc chưa gắn của trường", null],
      ["Mã đề: góc", null],
    ];
    for (const [sample, expected] of headerSamples) {
      expect(extractTexExamCode(sample)).toBe(expected);
    }

    const res = analyzeTexExam(NON_STANDARD_TEX, "de-lech-mau.tex");
    expect(res.detected_exam_code).toBe("709");

    const shuffled = shuffleTexExam({
      texSource: NON_STANDARD_TEX,
      fileName: "de-lech-mau.tex",
      numVersions: 1,
      seed: 123,
      examCodePrefix: "101",
    });
    const tex101 = resolveTexJobFile(shuffled.job_id, "de-101.tex");
    expect(tex101).not.toBeNull();
    const texStr = new TextDecoder().decode(tex101?.data);
    expect(texStr).toContain("Mã đề gốc: 101");
    expect(texStr).not.toContain("101ốc");
  });

  test("đề lệch mẫu có TikZ ở ngữ liệu chung + *B. + Mục 2/ + 3) + Câu chốt -> đếm đúng 1 hình, bật needs_ai_normalize", () => {
    const res = analyzeTexExam(NON_STANDARD_TEX, "de-lech-mau.tex");
    expect(res.detected_exam_code).toBe("709");
    expect(res.total_images).toBe(1);
    expect(res.needs_ai_normalize).toBe(true);
    expect(res.warnings[0]).toContain("ngữ liệu dùng chung");
    // Bài 1) nhận diện được *B. -> "B" và bóc sạch dấu *
    const q1 = res.parts[0]?.questions[0];
    expect(q1?.answer).toBe("B");
    expect(q1?.options[1]).not.toContain("*");
  });

  test("aiPreprocessTexExam(mode: 'auto') tự động nâng lên full_normalize, bảo toàn 100% TikZ và xuất .docx 100% MathType DSMT4 (0 OMML)", async () => {
    let capturedPrompt = "";
    const mockAiRunner: AiRunnerFn = async ({ prompt }) => {
      capturedPrompt = prompt;
      return {
        examCode: null, // kiểm tra fallback giữ nguyên mã đề 709 từ regex chuẩn
        notes: ["Đã ghép giả thiết đồ thị (C) và hình vẽ TikZ vào Bài 1 và Mục 2."],
        questions: [
          {
            kind: "mcq",
            stemTex: "Cho hàm số $y = x^3 - 3x + 2$ có đồ thị $(C)$:\n%%HTGRAPH_0%%\nGiá trị cực đại của hàm số bằng bao nhiêu?",
            optionsTex: ["$0$", "$4$", "$2$", "$-2$"],
            answer: "B",
            answerOrigin: "from_source",
            aiHint: null,
          },
          {
            kind: "mcq",
            stemTex: "Cho hàm số $y = x^3 - 3x + 2$ có đồ thị $(C)$:\n%%HTGRAPH_0%%\nSố giao điểm của $(C)$ và $y = 2$ là:",
            optionsTex: ["$0$", "$1$", "$2$", "$3$"],
            answer: "D",
            answerOrigin: "ai_solved",
            aiHint: "x^3 - 3x = 0 có 3 nghiệm phân biệt.",
          },
          {
            kind: "truefalse",
            stemTex: "Xét hàm số $g(x) = x^2 - 4x + 3$:",
            statementsTex: [
              "$g(0) = 3$",
              "$g(1) = 5$",
              "Đạo hàm $g'(x) = 2x - 4$",
              "Giá trị nhỏ nhất của $g(x)$ trên $\\mathbb{R}$ bằng $-1$",
            ],
            answer: "ĐSĐĐ",
            answerOrigin: "ai_solved",
            aiHint: "g(0)=3, g(1)=0, g'(x)=2x-4, min g = g(2) = -1.",
          },
          {
            kind: "short",
            stemTex: "Tìm nghiệm của phương trình $4x + 1 = 0$ (viết dạng số thập phân).",
            answer: "-0,25",
            answerOrigin: "ai_solved",
            aiHint: "4x = -1 => x = -0,25.",
          },
        ],
      } as any;
    };

    const result = await aiPreprocessTexExam({
      ctx: {} as any,
      texSource: NON_STANDARD_TEX,
      fileName: "de-lech-mau.tex",
      mode: "auto",
      remainingQuota: 9,
      aiRunner: mockAiRunner,
    });

    expect(capturedPrompt).toContain("%%HTGRAPH_0%%");
    expect(result.analysis.ai_mode_used).toBe("full_normalize");
    expect(result.analysis.detected_exam_code).toBe("709");
    expect(result.analysis.total_questions).toBe(4);
    expect(result.analysis.needs_ai_normalize).toBe(false);
    expect(result.analysis.ai_solved_count).toBe(3);
    expect(result.analysis.ai_solved_keys).toEqual({ I: [2], II: [1], III: [1] });

    const normalizedTex = result.analysis.normalized_tex ?? "";
    expect(normalizedTex).toContain("\\begin{tikzpicture}[scale=0.8]");
    expect(normalizedTex).toContain("plot (\\x, {(\\x)^3 - 3*(\\x) + 2})");
    expect(normalizedTex).not.toContain("%%HTGRAPH_0%%");

    // Trộn đề từ mã .tex đã chuẩn hóa và kiểm tra file .docx chứa MathType Equation.DSMT4 và 0 OMML
    const shuffled = shuffleTexExam({
      texSource: normalizedTex,
      fileName: "de-lech-mau.tex",
      numVersions: 1,
      seed: 2026,
      examCodePrefix: "101",
      stripMarks: true,
    });
    const docxEntry = resolveTexJobFile(shuffled.job_id, "de-101.docx");
    expect(docxEntry).not.toBeNull();
    const entries = listZipEntries(docxEntry!.data);
    const docXml = new TextDecoder().decode(entries.get("word/document.xml"));
    expect(docXml).toContain("Equation.DSMT4");
    expect(docXml).not.toContain("<m:oMath");
    const oleBins = Array.from(entries.keys()).filter((k) => k.startsWith("word/embeddings/oleObject"));
    expect(oleBins.length).toBeGreaterThan(0);
  });
});
