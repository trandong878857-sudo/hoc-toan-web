// Bộ tách TeX thuần code (splitTexQuestions) — test không cần DB.
//
// Cách chạy: bun test server/src/texSplit.test.ts
// Bao phủ lỗi 05/12: nguồn dạng \begin{ex} … \choice{…}{…}{…}{…}
// \end{ex} bị xếp thành tự luận + báo "Unknown environment 'ex'".
// "Câu" / "Chọn" viết qua escape \u để file không phụ thuộc encoding
// của trình soạn thảo.
import { describe, expect, test } from "bun:test";
import {
  classifyNonMathTexQuestion,
  convertTabularxToTabular,
  extractAnswerKey,
  LESSON_CODE_MAP,
  splitTexQuestions,
  splitTexQuestionsWithStems,
  stripTabularFigureWrappers,
  type ParsedTexQuestion,
} from "./actions";

const CAU = "C\u00e2u";
const CHON = "Ch\u1ecdn";

describe("splitTexQuestions — môi trường ex + \\choice trần", () => {
  test("hai khối ex với \\choice trần thành 2 câu trắc nghiệm, đáp án lấy từ \\loigiai", () => {
    const source = String.raw`
\begin{ex}
Cho hàm số $y = x^2 - 2x + 3$. Hàm số đồng biến trên khoảng nào?
\choice{$(-\infty; 1)$}{$(1; +\infty)$}{$(-2; 1)$}{$(0; 2)$}
\loigiai{Hàm số đồng biến trên $(1; +\infty)$. \textbf{${CHON} B.}}
\end{ex}
\begin{ex}
Tính $2 + 3$.
\choice{$4$}{$5$}{$6$}{$7$}
\end{ex}
`;
    const out = splitTexQuestions(source);
    expect(out.length).toBe(2);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.options).toEqual(["$(-\\infty; 1)$", "$(1; +\\infty)$", "$(-2; 1)$", "$(0; 2)$"]);
    expect(out[0]?.sourceAnswerTex).toBe("B");
    expect(out[0]?.promptTex).not.toMatch(/\\begin\{ex\}|\\end\{ex\}|\\choice|loigiai/);
    expect(out[1]?.detectedType).toBe("multiple_choice");
    expect(out[1]?.options[1]).toBe("$5$");
  });

  test("\\begin{ex}[...] có tham số vẫn tách được", () => {
    const out = splitTexQuestions(String.raw`
\begin{ex}[2.5]
$1+2$ bằng?
\choice{$2$}{$3$}{$4$}{$5$}
\end{ex}
`);
    expect(out.length).toBe(1);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.promptTex).not.toMatch(/\\begin\{ex\}/);
  });

  test("\\loigiai{...} tách lời giải riêng, không nuốt phần sau", () => {
    const out = splitTexQuestions(String.raw`
\begin{ex}
$1+1$ bằng bao nhiêu?
\loigiai{$2$.}
\end{ex}
`);
    expect(out[0]?.promptTex).toContain("$1+1$");
    expect(out[0]?.promptTex).not.toContain("loigiai");
    expect(out[0]?.sourceExplanationTex).toContain("$2$");
  });
});

describe("splitTexQuestions — hồi quy các dạng đã hỗ trợ", () => {
  test("\\choiceTwo / \\choiceFour với mốc Câu N. vẫn tách đủ", () => {
    const out = splitTexQuestions(String.raw`
\textbf{${CAU} 1.} Mệnh đề nào đúng?
\choiceTwo{$1+1=2$}{$1+1=3$}{$2+2=5$}{$3+3=6$}
\textbf{${CAU} 2.} Chọn đáp án đúng.
\choiceFour{$A$}{$B$}{$C$}{$D$}
`);
    expect(out.length).toBe(2);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.options.length).toBe(4);
    expect(out[1]?.detectedType).toBe("multiple_choice");
    expect(out[1]?.options.length).toBe(4);
  });

  test("\\choice trần kèm mốc Câu N. thành trắc nghiệm", () => {
    const out = splitTexQuestions(String.raw`
\textbf{${CAU} 1.} $2\times 3$ bằng bao nhiêu?
\choice{$5$}{$6$}{$7$}{$8$}
`);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.options.length).toBe(4);
  });

  test("môi trường tasks vẫn thành trắc nghiệm 4 phương án", () => {
    const out = splitTexQuestions(String.raw`
\textbf{${CAU} 1.} Giá trị của $x$ thỏa $x+1=2$ là
\begin{tasks}(4)
\task $0$
\task $1$
\task $2$
\task $3$
\end{tasks}
`);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.options.length).toBe(4);
  });
});

// Lỗi mẫu v1 (06/12): tiêu đề PHẦN dài dính lời giải, Đ/S viết thường
// không nhận, bảng đáp án tabular không đọc được.
// CHÚ Ý: chuỗi tiếng Việt trong file này PHẢI viết qua escape \u trong
// chuỗi thường — Bun làm hỏng ký tự có dấu khi nằm trong String.raw
// (probe 06/12: String.raw`Câu`.includes("Câu") === false, chuỗi thường
// thì đúng). Không dùng String.raw cho nguồn TeX có tiếng Việt.
const PHAN = "PH\u1ea6N";
const DUNG_UP = "\u0110\u00daNG";
const SAI_UP = "SAI";
const DUNG_LO = "\u0111\u00fang";
const SAI_LO = "sai";
const LOI_GIAI = "L\u1eddi gi\u1ea3i chi ti\u1ebft";
const XET = "X\u00e9t c\u00e1c m\u1ec7nh \u0111\u1ec1 sau";
const BANG_DAP_AN = "B\u1ea2NG \u0110\u00c1P \u00c1N";
// Tiêu đề PHẦN II đúng từng chữ trong mẫu v1 (~150 ký tự).
const PHAN_II =
  PHAN + " II. C\u00e2u tr\u1eafc nghi\u1ec7m \u0111\u00fang sai. H\u1ecdc sinh tr\u1ea3 l\u1eddi t\u1eeb c\u00e2u 1 \u0111\u1ebfn c\u00e2u 2. Trong m\u1ed7i \u00fd a), b), c), d) \u1edf m\u1ed7i c\u00e2u, h\u1ecdc sinh ch\u1ecdn \u0111\u00fang ho\u1eb7c sai. (2 c\u00e2u)";
const TF_ENUM =
  "\\begin{enumerate}[label=\\alph*)]\n\\item $1+1=2$.\n\\item $1+1=3$.\n\\item $2+2=4$.\n\\item $2+2=5$.\n\\end{enumerate}\n";
const tfSource = (answers: string): string =>
  "\\noindent\\textbf{" + CAU + " 1.} \\textbf{(NB)} " + XET + ":\n" +
  TF_ENUM +
  "\\textbf{" + LOI_GIAI + ":}\n" + answers;

describe("splitTexQuestions — lỗi mẫu v1", () => {
  test("tiêu đề PHẦN II dài (~150 ký tự, đúng mẫu v1) không dính vào lời giải câu cuối Phần I; câu Phần II nhận đúng mục", () => {
    const source =
      "\\noindent\\textbf{" + PHAN + " I. TR\u1eaeC NGHI\u1ec6M (1 c\u00e2u)}\n" +
      "\\noindent\\textbf{" + CAU + " 1.} \\textbf{(NB)} $1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $1+1=2$.\n\n\\textbf{" + CHON + " A.}\n" +
      "\\noindent\\textbf{" + PHAN_II + "}\n" +
      "\\noindent\\textbf{" + CAU + " 1.} \\textbf{(NB)} " + XET + ":\n" +
      TF_ENUM +
      "\\textbf{" + LOI_GIAI + ":}\na) " + DUNG_UP + ". b) " + SAI_UP + ". c) " + DUNG_UP + ". d) " + SAI_UP + ".\n";
    const out = splitTexQuestions(source);
    expect(out.length).toBe(2);
    expect(out[0]?.sourceExplanationTex).not.toContain(PHAN + " II");
    expect(out[1]?.section).toContain(PHAN + " II");
    expect(out[1]?.detectedType).toBe("true_false");
    expect(out[1]?.sourceAnswerTex).toBe("\u0110S\u0110S");
  });

  test("Đúng/Sai viết thường 'đúng/sai' vẫn nhận đáp án", () => {
    const out = splitTexQuestions(tfSource(
      "a) " + DUNG_LO + ".\nb) " + SAI_LO + ".\nc) " + DUNG_LO + ".\nd) " + DUNG_LO + ".\n",
    ));
    expect(out[0]?.detectedType).toBe("true_false");
    expect(out[0]?.sourceAnswerTex).toBe("\u0110S\u0110\u0110");
  });

  test("Đúng/Sai viết hoa đầu từ 'Đúng/Sai' vẫn nhận đáp án", () => {
    const out = splitTexQuestions(tfSource(
      "a) \u0110\u00fang. b) Sai. c) \u0110\u00fang. d) \u0110\u00fang.\n",
    ));
    expect(out[0]?.detectedType).toBe("true_false");
    expect(out[0]?.sourceAnswerTex).toBe("\u0110S\u0110\u0110");
  });
});

describe("extractAnswerKey — bảng đáp án kẻ ô tabular", () => {
  test("bảng 2 hàng (hàng số câu / hàng đáp án) sau BẢNG ĐÁP ÁN", () => {
    const source =
      "\\begin{center}\n\\bfseries " + BANG_DAP_AN + "\n\\end{center}\n" +
      "\\begin{tabular}{|c|c|c|c|}\n\\hline\n1 & 2 & 3 & 4 \\\\\n\\hline\nC & B & A & D \\\\\n\\hline\n\\end{tabular}\n";
    const key = extractAnswerKey(source);
    expect(key.get(1)).toBe("C");
    expect(key.get(2)).toBe("B");
    expect(key.get(3)).toBe("A");
    expect(key.get(4)).toBe("D");
  });

  test("bảng từng hàng 'số & đáp án' (có hàng tiêu đề Câu/Đáp án)", () => {
    const source =
      BANG_DAP_AN + "\n" +
      "\\begin{tabular}{c|c}\n" + CAU + " & \u0110\u00e1p \u00e1n \\\\\n\\hline\n1 & A \\\\\n2 & B \\\\\n3 & C \\\\\n\\end{tabular}\n";
    const key = extractAnswerKey(source);
    expect(key.get(1)).toBe("A");
    expect(key.get(2)).toBe("B");
    expect(key.get(3)).toBe("C");
  });

  test("dạng liệt kê cũ vẫn đọc được (hồi quy)", () => {
    const key = extractAnswerKey(BANG_DAP_AN + "\n1. A  2. B  3. C  4. D");
    expect(key.get(1)).toBe("A");
    expect(key.get(2)).toBe("B");
    expect(key.get(4)).toBe("D");
  });

  test("bảng tabular không dính vào lời giải câu cuối", () => {
    const source =
      "\\noindent\\textbf{" + CAU + " 1.} \\textbf{(NB)} $1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $1+1=2$.\n\n\\textbf{" + CHON + " A.}\n" +
      "\\begin{center}\n\\bfseries " + BANG_DAP_AN + "\n\\end{center}\n" +
      "\\begin{tabular}{|c|c|}\n\\hline\n1 \\\\\n\\hline\nA \\\\\n\\hline\n\\end{tabular}\n";
    const out = splitTexQuestions(source);
    expect(out.length).toBe(1);
    expect(out[0]?.sourceExplanationTex).not.toContain(BANG_DAP_AN);
    expect(out[0]?.sourceExplanationTex).not.toContain("tabular");
  });
});

describe("splitTexQuestions — hồi quy lỗi đã sửa trước đây", () => {
  test("\\dapAn{} rỗng được gỡ khỏi đề, không hiện thành chữ", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.} \\textbf{(NB)} $1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\dapAn{}\n" +
      "\\textbf{" + LOI_GIAI + ":} $1+1=2$.\n",
    );
    expect(out[0]?.detectedType).toBe("short_answer");
    expect(out[0]?.sourceAnswerTex).toBe("");
    expect(out[0]?.promptTex).not.toContain("dapAn");
  });
});

describe("extractAnswerKey — chỉ đọc bảng cuối đề", () => {
  test("cụm từ BẢNG ĐÁP ÁN trong ghi chú đầu file không tạo đáp án ảo", () => {
    const key = extractAnswerKey(
      "% Ghi ch\u00fa: xem b\u1ea3ng \u0111\u00e1p \u00e1n cu\u1ed1i \u0111\u1ec1, v\u00ed d\u1ee5 5. D\n" +
      BANG_DAP_AN + "\n1. A  2. B",
    );
    expect(key.get(1)).toBe("A");
    expect(key.get(2)).toBe("B");
    expect(key.get(5)).toBeUndefined();
  });
});

// Dòng meta mẫu v2 %[mã bài|mức độ|C/R|vid:...] ngay sau "Câu N." (06/12).
// Chuỗi tiếng Việt viết qua escape \u trong chuỗi thường (xem chú thích
// đầu khối lỗi mẫu v1) — không dùng String.raw cho nguồn có tiếng Việt.
const mcSourceV2 = (meta: string, tag: string): string =>
  "\\noindent\\textbf{" + CAU + " 1.}\n" + meta + "\n" + tag + " $1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
  "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n" +
  "\\textbf{" + LOI_GIAI + ":} $1+1=2$.\n\n\\textbf{" + CHON + " A.}\n";
const tfSourceV2 = (meta: string, answers: string): string =>
  "\\noindent\\textbf{" + CAU + " 1.}\n" + meta + "\n" + XET + ":\n" +
  TF_ENUM +
  "\\textbf{" + LOI_GIAI + ":}\n" + answers;
const TF_ANSWERS = "a) " + DUNG_UP + ". b) " + SAI_UP + ". c) " + DUNG_UP + ". d) " + SAI_UP + ".\n";

describe("splitTexQuestions — dòng meta mẫu v2 %[...]", () => {
  test("meta %[10.17|NB|C] được đọc và gỡ khỏi đề", () => {
    const out = splitTexQuestions(mcSourceV2("%[10.17|NB|C]", ""));
    expect(out.length).toBe(1);
    expect(out[0]?.promptTex).not.toContain("%[");
    expect(out[0]?.promptTex).not.toContain("10.17");
    expect(out[0]?.metaLessonCode).toBe("10.17");
    expect(out[0]?.metaLevel).toBe(1);
    expect(out[0]?.metaVisibility).toBe("public");
    expect(out[0]?.metaVideoRef).toBe("");
    expect(out[0]?.metaProblems).toEqual([]);
    expect(out[0]?.levelHint).toBe(1);
  });

  test("mức trong meta thắng thẻ (VDC) ở đầu câu", () => {
    const out = splitTexQuestions(mcSourceV2("%[10.1|NB|C]", "\\textbf{(VDC)}"));
    expect(out[0]?.metaLevel).toBe(1);
    expect(out[0]?.levelHint).toBe(1);
    expect(out[0]?.promptTex).not.toContain("(VDC)");
  });

  test("mã bài trống %[|NB|C] không gắn bài, không báo lỗi", () => {
    const out = splitTexQuestions(mcSourceV2("%[|NB|C]", ""));
    expect(out[0]?.metaLessonCode).toBe("");
    expect(out[0]?.metaLevel).toBe(1);
    expect(out[0]?.metaProblems).toEqual([]);
  });

  test("mã bài sai %[10.99|NB|C] được ghi vấn đề, không tự đoán", () => {
    const out = splitTexQuestions(mcSourceV2("%[10.99|NB|C]", ""));
    expect(out[0]?.metaLessonCode).toBe("10.99");
    expect(out[0]?.metaProblems.length).toBe(1);
    expect(out[0]?.metaProblems[0]).toContain("10.99");
  });

  test("mức sai %[10.1|XX|C] được ghi vấn đề, mức về null", () => {
    const out = splitTexQuestions(mcSourceV2("%[10.1|XX|C]", ""));
    expect(out[0]?.metaLevel).toBeNull();
    expect(out[0]?.metaProblems.length).toBe(1);
    expect(out[0]?.metaProblems[0]).toContain("XX");
  });

  test("chữ C/R sai %[10.1|NB|X] được ghi vấn đề, mặc định Công khai", () => {
    const out = splitTexQuestions(mcSourceV2("%[10.1|NB|X]", ""));
    expect(out[0]?.metaVisibility).toBeNull();
    expect(out[0]?.metaProblems.length).toBe(1);
  });

  test("R là Riêng tư, vid: link YouTube được giữ nguyên", () => {
    const out = splitTexQuestions(mcSourceV2("%[10.1|TH|R|vid:https://youtu.be/xxxxxxxxxxx]", ""));
    expect(out[0]?.metaVisibility).toBe("private");
    expect(out[0]?.metaVideoRef).toBe("https://youtu.be/xxxxxxxxxxx");
    expect(out[0]?.metaLevel).toBe(2);
  });

  test("vid: chỉ ID YouTube (11 ký tự) được giữ nguyên", () => {
    const out = splitTexQuestions(mcSourceV2("%[10.1|NB|C|vid:xxxxxxxxxxx]", ""));
    expect(out[0]?.metaVideoRef).toBe("xxxxxxxxxxx");
  });

  test("mã DGNL %[DGNL.L|VDT|C] được đọc, mức 3", () => {
    const out = splitTexQuestions(mcSourceV2("%[DGNL.L|VDT|C]", ""));
    expect(out[0]?.metaLessonCode).toBe("DGNL.L");
    expect(out[0]?.metaLevel).toBe(3);
    expect(out[0]?.metaProblems).toEqual([]);
  });

  test("không có dòng meta: trường meta rỗng, mức lấy từ thẻ như cũ", () => {
    const out = splitTexQuestions(tfSource("a) " + DUNG_LO + ".\nb) " + SAI_LO + ".\nc) " + DUNG_LO + ".\nd) " + DUNG_LO + ".\n"));
    expect(out[0]?.metaLessonCode).toBe("");
    expect(out[0]?.metaLevel).toBeNull();
    expect(out[0]?.metaVisibility).toBeNull();
    expect(out[0]?.metaVideoRef).toBe("");
    expect(out[0]?.metaProblems).toEqual([]);
    expect(out[0]?.levelHint).toBe(1);
  });

  test("dòng %[...] không ở đầu câu thì không phải meta", () => {
    const source =
      "\\noindent\\textbf{" + CAU + " 1.} $1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "%[10.17|NB|C]\n" +
      "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n";
    const out = splitTexQuestions(source);
    expect(out[0]?.metaLessonCode).toBe("");
    expect(out[0]?.metaProblems).toEqual([]);
  });

  test("câu Đ/S mẫu v2 %[10.17|NB|C] tách đủ 4 ý, đáp án đúng", () => {
    const out = splitTexQuestions(tfSourceV2("%[10.17|NB|C]", TF_ANSWERS));
    expect(out.length).toBe(1);
    expect(out[0]?.detectedType).toBe("true_false");
    expect(out[0]?.options.length).toBe(4);
    expect(out[0]?.sourceAnswerTex).toBe("\u0110S\u0110S");
    expect(out[0]?.metaLessonCode).toBe("10.17");
    expect(out[0]?.metaLevel).toBe(1);
    expect(out[0]?.promptTex).not.toContain("%[");
  });
});

describe("LESSON_CODE_MAP — mã bài mẫu v2", () => {
  test("mã lớp 10/11/12 và DGNL tra đúng bài + khối", () => {
    expect(LESSON_CODE_MAP["10.17"]).toEqual({ grade: "L\u1edbp 10", title: "B\u00e0i 17: D\u1ea5u c\u1ee7a tam th\u1ee9c b\u1eadc hai" });
    expect(LESSON_CODE_MAP["11.5"]).toEqual({ grade: "L\u1edbp 11", title: "B\u00e0i 5: D\u00e3y s\u1ed1" });
    expect(LESSON_CODE_MAP["12.19"]).toEqual({ grade: "L\u1edbp 12", title: "B\u00e0i 19: C\u00f4ng th\u1ee9c x\u00e1c su\u1ea5t to\u00e0n ph\u1ea7n v\u00e0 c\u00f4ng th\u1ee9c Bayes" });
    expect(LESSON_CODE_MAP["DGNL.T"]).toEqual({ grade: "\u00d4n thi \u0110GNL", title: "To\u00e1n h\u1ecdc" });
    expect(LESSON_CODE_MAP["DGNL.L"]).toEqual({ grade: "\u00d4n thi \u0110GNL", title: "To\u00e1n logic" });
    expect(LESSON_CODE_MAP["DGNL.S"]).toEqual({ grade: "\u00d4n thi \u0110GNL", title: "Ph\u00e2n t\u00edch s\u1ed1 li\u1ec7u" });
    expect(LESSON_CODE_MAP["10.99"]).toBeUndefined();
    expect(Object.keys(LESSON_CODE_MAP).length).toBe(27 + 33 + 19 + 3);
  });
});

// Ba lỗi phát hiện khi kiểm dò bộ DE REN CK2 (06/12).
// 1) \choiceOne (mẫu v2, 1 phương án duy nhất khi in) bị xếp thành tự luận.
// 2) Tiêu đề phần (\noindent\textbf{PHẦN II...} kèm \textit{...} ở cuối)
//    rò vào cuối lời giải câu trước.
// 3) Dòng chú thích % rò vào đầu đề (% CẢNH BÁO...) và đầu phương án
//    (\choiceTwo{%\n...}).
// Chuỗi tiếng Việt viết qua escape \u trong chuỗi thường (xem chú thích
// đầu khối lỗi mẫu v1) — không dùng String.raw cho nguồn có tiếng Việt.
describe("splitTexQuestions — lỗi bộ DE REN CK2 (\\choiceOne, tiêu đề phần, dòng %)", () => {
  test("\\choiceOne thành trắc nghiệm 4 phương án, đáp án lấy từ lời giải", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 12.}\n%[10.26|NB|C]\n" +
      "$\\Omega$ c\u1ee7a ph\u00e9p th\u1eed l\u00e0\n" +
      "\\choiceOne{$A$}{$B$}{$C$}{$D$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $\\Omega$ l\u00e0 t\u1eadp $C$.\n\n\\textbf{" + CHON + " C.}\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.options).toEqual(["$A$", "$B$", "$C$", "$D$"]);
    expect(out[0]?.sourceAnswerTex).toBe("C");
    expect(out[0]?.promptTex).not.toContain("choiceOne");
  });

  test("tiêu đề phần ở cuối lời giải câu trước bị gỡ, không rò vào lời giải", () => {
    const source =
      "\\noindent\\textbf{" + CAU + " 1.} $1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $1+1=2$.\n\n\\textbf{" + CHON + " A.}\n\n" +
      "\\vspace{6pt}\n" +
      "\\noindent\\textbf{" + PHAN + " II. C\u00e2u tr\u1eafc nghi\u1ec7m \u0111\u00fang sai.} \\textit{Th\u00ed sinh tr\u1ea3 l\u1eddi t\u1eeb c\u00e2u 1 \u0111\u1ebfn c\u00e2u 2.}\n\n" +
      "\\noindent\\textbf{" + CAU + " 2.} $2+2$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$3$}{$4$}{$5$}{$6$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $2+2=4$.\n\n\\textbf{" + CHON + " B.}\n";
    const out = splitTexQuestions(source);
    expect(out.length).toBe(2);
    expect(out[0]?.sourceExplanationTex).not.toContain(PHAN);
    expect(out[0]?.sourceExplanationTex).not.toContain("vspace");
    expect(out[0]?.sourceExplanationTex).toContain(CHON + " A.");
    expect(out[1]?.detectedType).toBe("multiple_choice");
    expect(out[1]?.promptTex).not.toContain(PHAN);
  });

  test("dòng chú thích % ở đầu đề và đầu phương án bị gỡ", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.}\n" +
      "%[10.17|NB|C]\n" +
      "% Ghi ch\u00fa: d\u00f2ng n\u00e0y kh\u00f4ng ph\u1ea3i \u0111\u1ec1 b\u00e0i.\n" +
      "$1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{%\n$2$}{%\n$3$}{%\n$4$}{%\n$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $1+1=2$.\n\n\\textbf{" + CHON + " A.}\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.promptTex).not.toContain("%");
    expect(out[0]?.promptTex).toContain("$1+1$");
    expect(out[0]?.options).toEqual(["$2$", "$3$", "$4$", "$5$"]);
    expect(out[0]?.metaLessonCode).toBe("10.17");
  });
});

// Lỗi rò \textit{...} trong lời giải (phát hiện khi kiểm hiển thị bộ
// DE REN CK2, 06/12): regex cũ [^{}]* không khớp khi nội dung chứa
// công thức có ngoặc — vd \textit{(Lưu ý: $S = \{-1; 2\}$)} rò nguyên
// lệnh ra màn hình (đề 67 vị trí 7, đề 69 vị trí 11). Chuỗi tiếng Việt
// viết qua escape \u (xem chú thích đầu file).
describe("cleanSolutionText — gỡ \\textit/\\textbf/\\emph có ngoặc lồng nhau", () => {
  test("\\textit{(Lưu ý: ...)} chứa công thức có ngoặc vẫn gỡ lệnh, giữ nội dung", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 7.}\n%[10.17|NB|C]\n" +
      "Cho tam th\u1ee9c $f(x) = -x^2 + x + 2$.\n" +
      "\\choiceFour{$\\Delta = 3$}{$\\Delta = 9$}{$\\Delta = 5$}{$\\Delta = 7$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $\\Delta = 9$.\n\n" +
      "\\textit{(L\u01b0u \u00fd: C\u1ea3 $4$ ph\u01b0\u01a1ng \u00e1n \u0111\u1ec1u kh\u00f4ng kh\u1edbp $S = \\{-1; 2\\}$.)}\n\n" +
      "\\textbf{" + CHON + " B.}\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.sourceAnswerTex).toBe("B");
    expect(out[0]?.sourceExplanationTex).not.toContain("\\textit");
    expect(out[0]?.sourceExplanationTex).toContain("(L\u01b0u \u00fd:");
    expect(out[0]?.sourceExplanationTex).toContain("$S = \\{-1; 2\\}$");
    expect(out[0]?.sourceExplanationTex).toContain(CHON + " B.");
  });

  test("\\textbf{...} chứa công thức có ngoặc vẫn đổi thành **...**", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.}\n%[10.17|NB|C]\n" +
      "$1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $1+1=2$.\n\n" +
      "\\textbf{K\u1ebft qu\u1ea3: $\\dfrac{1}{2}$ l\u00e0 \u0111\u00e1p \u00e1n.}\n\n" +
      "\\textbf{" + CHON + " A.}\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.sourceExplanationTex).not.toContain("\\textbf");
    expect(out[0]?.sourceExplanationTex).toContain("**K\u1ebft qu\u1ea3: $\\dfrac{1}{2}$");
    expect(out[0]?.sourceExplanationTex).toContain(CHON + " A.");
  });

  test("\\emph{...} đổi thành *...*", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.}\n%[10.17|NB|C]\n" +
      "$1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $1+1=2$. \\emph{\u0110i\u1ec1u n\u00e0y quan tr\u1ecdng.}\n\n" +
      "\\textbf{" + CHON + " A.}\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.sourceExplanationTex).not.toContain("\\emph");
    expect(out[0]?.sourceExplanationTex).toContain("*\u0110i\u1ec1u n\u00e0y quan tr\u1ecdng.*");
  });

  test("mốc lời giải \\textbf{Lời giải ...:} không để lại dấu } ở đầu lời giải", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.}\n%[10.17|NB|C]\n" +
      "$1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $1+1=2$.\n\n\\textbf{" + CHON + " A.}\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.sourceExplanationTex).toMatch(/^\$1\+1=2\$/);
    expect(out[0]?.sourceExplanationTex).not.toMatch(/^\\s*\\}/);
  });
});

describe("extractChooseAnswer — ghi chú nhắc đáp án sai trước, kết luận sau (DE 10 #9, CK1)", () => {
  test("ghi chú (\\textit{Lưu ý: ... ghi nhầm Chọn B.}) + kết luận \\textbf{Chọn D.} → đáp án D", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 9.}\n%[10.5|TH|C]\n" +
      "Cho bi\u1ebft $\\sin\\dfrac{\\alpha}{3} = \\dfrac{3}{5}$. Gi\u00e1 tr\u1ecb c\u1ee7a $P = 3\\sin^2\\dfrac{\\alpha}{3} + 5\\cos^2\\dfrac{\\alpha}{3}$ l\u00e0\n" +
      "\\choiceFour{$P = \\dfrac{111}{25}$.}{$P = \\dfrac{105}{25}$.}{$P = \\dfrac{109}{25}$.}{$P = \\dfrac{107}{25}$.}\n" +
      "\\textbf{" + LOI_GIAI + ":} $P = \\dfrac{107}{25}$. (\\textit{L\u01b0u \u00fd: \u0110\u1ec1 g\u1ed1c t\u00ednh ra $\\dfrac{107}{25}$ nh\u01b0ng ghi nh\u1ea7m " + CHON + " B.})\n\n" +
      "\\textbf{" + CHON + " D.}\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.sourceAnswerTex).toBe("D");
  });

  test("chỉ một \"Chọn B.\" trơn (không bôi đậm) → vẫn lấy B", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.}\n%[10.17|NB|C]\n" +
      "$1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $1+1=2$. " + CHON + " B.\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.sourceAnswerTex).toBe("B");
  });

  test("ghi chú nhắc \"Chọn A\" trơn + kết luận \"Chọn B.\" trơn (không bôi đậm) → lấy B (lần cuối)", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.}\n%[10.17|NB|C]\n" +
      "$1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $1+1=2$ (ghi nh\u1ea7m " + CHON + " A). " + CHON + " B.\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.sourceAnswerTex).toBe("B");
  });
});

describe("cleanTexPrompt — gỡ \\textbf/\\textit/\\emph trong đề bài (CK1 Đề 10 #16)", () => {
  test("\\textbf{Giá trị $x_i$} trong ô bảng thành **...**, bảng tabular giữ nguyên", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 16.}\n%[10.13|TH|C]\n" +
      "M\u1eabu s\u1ed1 li\u1ec7u khi cho b\u1ea3ng t\u1ea7n s\u1ed1 t\u01b0\u01a1ng \u0111\u1ed1i d\u01b0\u1edbi \u0111\u00e2y:\n\n" +
      "\\begin{tabular}{|c|c|c|c|c|c|}\n\\hline\n\\textbf{Gi\u00e1 tr\u1ecb $x_i$} & $4$ & $5$ & $6$ & $7$ & $8$ \\\\\n\\hline\n\\textbf{T\u1ea7n s\u1ed1 t\u01b0\u01a1ng \u0111\u1ed1i $f_i$} & $0,1$ & $0,5$ & $0,2$ & $0,1$ & $0,1$ \\\\\n\\hline\n\\end{tabular}\n\n" +
      "Bi\u1ebft k\u00edch th\u01b0\u1edbc m\u1eabu l\u00e0 $10$.\n" +
      "\\choiceTwo{$5$}{$5,6$}{$6$}{$7$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $5,6$.\n\n\\textbf{" + CHON + " B.}\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.promptTex).not.toContain("\\textbf");
    expect(out[0]?.promptTex).toContain("**Gi\u00e1 tr\u1ecb $x_i$**");
    expect(out[0]?.promptTex).toContain("**T\u1ea7n s\u1ed1 t\u01b0\u01a1ng \u0111\u1ed1i $f_i$**");
    expect(out[0]?.promptTex).toContain("\\begin{tabular}");
  });

  test("\\textbf trong nhãn TikZ giữ nguyên (không đổi thành **...**)", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.}\n%[10.7|NB|C]\n" +
      "Cho h\u00ecnh v\u1ebd sau:\n" +
      "\\begin{tikzpicture}\n\\draw (0,0) -- (2,0);\n\\node[below] at (0,0) {\\textbf{A}};\n\\node[below] at (2,0) {\\textbf{B}};\n\\end{tikzpicture}\n" +
      "\u0110\u1ed9 d\u00e0i $AB$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$1$}{$2$}{$3$}{$4$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $AB = 2$.\n\n\\textbf{" + CHON + " B.}\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.promptTex).toContain("@@TIKZ@@");
    expect(out[0]?.promptTex).toContain("\\textbf{A}");
    expect(out[0]?.promptTex).toContain("\\textbf{B}");
    expect(out[0]?.promptTex).not.toContain("**A**");
  });
});

describe("cleanSolutionText — khối align* thành từng công thức hiển thị (CK1 Đề 01 #20)", () => {
  const alignSource = (separator: string): string =>
    "\\noindent\\textbf{" + CAU + " 20.}\n%[10.7|VDT|C]\n" +
    "Cho h\u00ecnh b\u00ecnh h\u00e0nh $ABCD$. G\u1ecdi $E$ v\u00e0 $F$ l\u00e0 hai \u0111i\u1ec3m th\u1ecfa m\u00e3n $\\overrightarrow{BE} = \\dfrac{1}{3}\\overrightarrow{BC}$, $\\overrightarrow{BF} = \\dfrac{1}{4}\\overrightarrow{BD}$. Khi \u0111\u00f3 $\\overrightarrow{AE} = k\\overrightarrow{AF}$. T\u00ecm $k$.\n" +
    "\\textbf{" + LOI_GIAI + ":} Ph\u00e2n t\u00edch $\\overrightarrow{AE}$ v\u00e0 $\\overrightarrow{AF}$:\n" +
    "\\begin{align*}\n" +
    "  \\overrightarrow{AE} &= \\overrightarrow{AB} + \\dfrac{1}{3}\\overrightarrow{AD}," + separator +
    "  \\overrightarrow{AF} &= \\dfrac{3}{4}\\overrightarrow{AB} + \\dfrac{1}{4}\\left(\\overrightarrow{AD} - \\overrightarrow{AB}\\right).\n" +
    "\\end{align*}\n" +
    "Suy ra $k = \\dfrac{4}{3} \\approx 1,33$.\n" +
    "\\dapAn{1,33}\n";

  test("hai hàng align* (ngăn bằng \\\\) thành hai khối \\[...\\], giữ \\left/\\right", () => {
    const out = splitTexQuestions(alignSource(" \\\\\n"));
    expect(out.length).toBe(1);
    expect(out[0]?.detectedType).toBe("short_answer");
    expect(out[0]?.sourceAnswerTex).toBe("1,33");
    const expl = out[0]?.sourceExplanationTex ?? "";
    expect(expl).not.toContain("\\begin{align");
    expect(expl).not.toContain("\\end{align");
    expect(expl).not.toContain("&=");
    expect(expl).toContain("\\[\n\\overrightarrow{AE} = \\overrightarrow{AB} + \\dfrac{1}{3}\\overrightarrow{AD},\n\\]");
    expect(expl).toContain("\\[\n\\overrightarrow{AF} = \\dfrac{3}{4}\\overrightarrow{AB} + \\dfrac{1}{4}\\left(\\overrightarrow{AD} - \\overrightarrow{AB}\\right).\n\\]");
    expect(expl).toContain("Suy ra $k = \\dfrac{4}{3}");
  });

  test("hai hàng align* ngăn bằng dòng trống (dạng đã lưu trong DB) vẫn tách đúng", () => {
    const out = splitTexQuestions(alignSource("\n\n"));
    expect(out.length).toBe(1);
    const expl = out[0]?.sourceExplanationTex ?? "";
    expect(expl).not.toContain("\\begin{align");
    expect(expl).not.toContain("&=");
    expect(expl.match(/\\\[/g)?.length).toBe(2);
    expect(expl).toContain("\\overrightarrow{AE} = \\overrightarrow{AB}");
    expect(expl).toContain("\\overrightarrow{AF} = \\dfrac{3}{4}\\overrightarrow{AB}");
  });
});

// 3 lỗi parser bộ BO DE REN CTM Chương 6 (06/12): parser đọc sai 108/330
// đáp án. Chuỗi tiếng Việt viết qua escape \u (xem chú thích đầu file).
describe("splitTexQuestions — lỗi bộ BO DE REN CTM Chương 6", () => {
  test("\\noindent\\textit{Lời giải.} được nhận làm mốc lời giải (B2/B5, 132 câu)", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.}\n%[10.16|NB|C]\n" +
      "Cho h\u00e0m s\u1ed1 $y = x^2 - 2x + 3$.\n" +
      "\\choiceFour{$1$}{$2$}{$3$}{$4$}\n" +
      "\\noindent\\textit{L\u1eddi gi\u1ea3i.}\n" +
      "H\u00e0m s\u1ed1 \u0111\u1ed3ng bi\u1ebfn tr\u00ean $(1; +\\infty)$.\n\n" +
      "\\textbf{" + CHON + " B.}\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.sourceAnswerTex).toBe("B");
    expect(out[0]?.sourceExplanationTex).not.toBe("");
    expect(out[0]?.sourceExplanationTex).toContain("$(1; +\\infty)$");
    expect(out[0]?.promptTex).not.toContain("L\u1eddi gi\u1ea3i");
  });

  test("Đ/S không nhãn (\\item \\textbf{ĐÚNG.}) vẫn đọc đủ 4 ý theo thứ tự (B1)", () => {
    const out = splitTexQuestions(tfSource(
      "\\begin{enumerate}[label=\\alph*), leftmargin=1.5em, itemsep=2pt]\n" +
      "  \\item \\textbf{" + DUNG_UP + ".} $1+1=2$.\n" +
      "  \\item \\textbf{" + SAI_UP + ".} $1+1=3$.\n" +
      "  \\item \\textbf{" + DUNG_UP + ".} $2+2=4$.\n" +
      "  \\item \\textbf{" + SAI_UP + ".} $2+2=5$.\n" +
      "\\end{enumerate}\n",
    ));
    expect(out[0]?.detectedType).toBe("true_false");
    expect(out[0]?.sourceAnswerTex).toBe("\u0110S\u0110S");
  });

  test("tiêu đề phần + \\medskip ở cuối lời giải bị gỡ, không rò vào lời giải (B4)", () => {
    const source =
      "\\noindent\\textbf{" + CAU + " 12.} $1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $1+1=2$.\n\n\\textbf{" + CHON + " A.}\n\n" +
      "\\noindent\\textbf{" + PHAN + " II. C\u00e2u tr\u1eafc nghi\u1ec7m \u0111\u00fang sai.} \\textit{Th\u00ed sinh tr\u1ea3 l\u1eddi t\u1eeb c\u00e2u 1 \u0111\u1ebfn c\u00e2u 2.}\n" +
      "\\medskip\n\n" +
      "\\noindent\\textbf{" + CAU + " 13.} $2+2$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$3$}{$4$}{$5$}{$6$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $2+2=4$.\n\n\\textbf{" + CHON + " B.}\n";
    const out = splitTexQuestions(source);
    expect(out.length).toBe(2);
    expect(out[0]?.sourceExplanationTex).not.toContain(PHAN);
    expect(out[0]?.sourceExplanationTex).not.toContain("medskip");
    expect(out[0]?.sourceExplanationTex).toContain(CHON + " A.");
    expect(out[1]?.detectedType).toBe("multiple_choice");
    expect(out[1]?.promptTex).not.toContain(PHAN);
  });
});

// Lỗi rò tiêu đề phần có lệnh cỡ chữ (phát hiện khi kiểm dò bộ
// BO DE REN CTM Chương 8, B3-DE01/02/03 #12 + #16, 06/12): tiêu đề phần
// viết \noindent\textbf{\large PHẦN II. ...} → sau khi gỡ \textbf
// thành **\large PHẦN II. ...**; 2 regex cũ trong isJunk chờ PHẦN ngay
// sau ** / \textbf{ nên không khớp, tiêu đề rò vào cuối lời giải.
// Chuỗi tiếng Việt viết qua escape \u (xem chú thích đầu file).
describe("splitTexQuestions — lỗi bộ BO DE REN CTM Chương 8 (tiêu đề phần có \\large)", () => {
  test("dạng thô \\noindent\\textbf{\\large PHẦN II.} ở cuối lời giải bị gỡ (B3 #12)", () => {
    const source =
      "\\noindent\\textbf{" + CAU + " 12.} $1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $1+1=2$.\n\n\\textbf{" + CHON + " B.}\n\n" +
      "\\vspace{0.4cm}\n\n" +
      "\\noindent\\textbf{\\large " + PHAN + " II. C\u00e2u tr\u1eafc nghi\u1ec7m \u0111\u00fang sai.} \\textit{Th\u00ed sinh tr\u1ea3 l\u1eddi t\u1eeb c\u00e2u 13 \u0111\u1ebfn c\u00e2u 16.}\n\n" +
      "\\noindent\\textbf{" + CAU + " 13.} $2+2$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$3$}{$4$}{$5$}{$6$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $2+2=4$.\n\n\\textbf{" + CHON + " A.}\n";
    const out = splitTexQuestions(source);
    expect(out.length).toBe(2);
    expect(out[0]?.sourceExplanationTex).not.toContain(PHAN);
    expect(out[0]?.sourceExplanationTex).not.toContain("large");
    expect(out[0]?.sourceExplanationTex).not.toContain("vspace");
    expect(out[0]?.sourceExplanationTex).toContain(CHON + " B.");
    expect(out[1]?.detectedType).toBe("multiple_choice");
    expect(out[1]?.promptTex).not.toContain(PHAN);
  });

  test("dạng đã dọn **\\large PHẦN III.** ở cuối lời giải bị gỡ (B3 #16)", () => {
    const source =
      "\\noindent\\textbf{" + CAU + " 16.} $1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $1+1=2$.\n\n\\textbf{" + CHON + " A.}\n\n" +
      "\\vspace{0.4cm}\n\n" +
      "**\\large " + PHAN + " III. C\u00e2u tr\u1eafc nghi\u1ec7m tr\u1ea3 l\u1eddi ng\u1eafn.** *Th\u00ed sinh tr\u1ea3 l\u1eddi t\u1eeb c\u00e2u 17 \u0111\u1ebfn c\u00e2u 22.*\n\n" +
      "\\noindent\\textbf{" + CAU + " 17.} $2+2$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$3$}{$4$}{$5$}{$6$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $2+2=4$.\n\n\\textbf{" + CHON + " B.}\n";
    const out = splitTexQuestions(source);
    expect(out.length).toBe(2);
    expect(out[0]?.sourceExplanationTex).not.toContain(PHAN);
    expect(out[0]?.sourceExplanationTex).not.toContain("large");
    expect(out[0]?.sourceExplanationTex).not.toContain("vspace");
    expect(out[0]?.sourceExplanationTex).toContain(CHON + " A.");
    expect(out[1]?.detectedType).toBe("multiple_choice");
    expect(out[1]?.promptTex).not.toContain(PHAN);
  });
});

// Lỗi dồn hàng hệ phương trình cases trong lời giải (phát hiện khi kiểm
// tra hiển thị Chương 6 bằng trình duyệt thật, B2-DE03 #15, 06/12):
// cleanSolutionText đổi \\ cuối dòng thành xuống dòng thật cả trong vùng
// toán \[...\] / $...$, làm mất dấu ngắt hàng của cases/aligned/... nên
// KaTeX/MathJax dồn 2 hàng thành 1 dòng ("−b/(2a) = 04a−2b+4=0").
// Chuỗi tiếng Việt viết qua escape \u (xem chú thích đầu file).
describe("cleanSolutionText — giữ \\\\ ngắt hàng trong cases/aligned (B2-DE03 #15, C6)", () => {
  test("hệ cases trong \\[...\\] giữ \\\\, các hàng không dồn", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 15.}\n%[10.16|TH|C]\n" +
      "Cho h\u00e0m s\u1ed1 b\u1eadc hai $y = ax^2 + bx + c$ ($a \\neq 0$) c\u00f3 \u0111\u1ed3 th\u1ecb nh\u01b0 h\u00ecnh v\u1ebd.\n" +
      "\\choiceFour{$a = 1$}{$a = -1$}{$a = 2$}{$a = -2$}\n" +
      "\\textbf{" + LOI_GIAI + ":} Parabol \u0111i qua \u0111i\u1ec3m $I(0; 4)$ n\u00ean $c = 4$.\n" +
      "V\u00ec parabol \u0111i qua \u0111i\u1ec3m $A(-2; 0)$ v\u00e0 c\u00f3 \u0111\u1ec9nh $I(0; 4)$ n\u00ean:\n" +
      "\\[\n\\begin{cases}\n-\\dfrac{b}{2a} = 0 \\\\\n4a - 2b + 4 = 0\n\\end{cases}\n\\]\n" +
      "Suy ra $a = -1$, $b = 0$.\n\n" +
      "\\textbf{" + CHON + " B.}\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.sourceAnswerTex).toBe("B");
    const expl = out[0]?.sourceExplanationTex ?? "";
    expect(expl).toContain("\\begin{cases}");
    expect(expl).toContain("\\end{cases}");
    expect(expl).toContain("-\\dfrac{b}{2a} = 0 \\\\");
    expect(expl).toContain("4a - 2b + 4 = 0");
    expect(expl).not.toContain("= 0\n\n4a");
    expect(expl).not.toContain("= 04a");
  });

  test("cases inline $...$ và aligned trong \\[...\\] giữ \\\\", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.}\n%[10.16|NB|C]\n" +
      "H\u1ec7 ph\u01b0\u01a1ng tr\u00ecnh n\u00e0o c\u00f3 nghi\u1ec7m duy nh\u1ea5t?\n" +
      "\\choiceFour{$A$}{$B$}{$C$}{$D$}\n" +
      "\\textbf{" + LOI_GIAI + ":} H\u1ec7 c\u00f3 nghi\u1ec7m $\\begin{cases} a = 3 \\\\ b = -2. \\end{cases}$ duy nh\u1ea5t.\n" +
      "Gi\u1ea3i h\u1ec7:\n" +
      "\\[\n\\begin{aligned}\nx + y &= 5 \\\\\nx - y &= 1\n\\end{aligned}\n\\]\n" +
      "Suy ra $x = 3$, $y = 2$.\n\n" +
      "\\textbf{" + CHON + " A.}\n",
    );
    expect(out.length).toBe(1);
    const expl = out[0]?.sourceExplanationTex ?? "";
    expect(expl).toContain("$\\begin{cases} a = 3 \\\\ b = -2. \\end{cases}$");
    expect(expl).toContain("x + y &= 5 \\\\");
    expect(expl).toContain("x - y &= 1");
    expect(expl).not.toContain("= 5\n\nx - y");
  });

  test("\\\\ cuối dòng trong văn bản thường vẫn đổi thành xuống dòng", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.}\n%[10.16|NB|C]\n" +
      "$1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} D\u00f2ng m\u1ed9t \\\\\n" +
      "D\u00f2ng hai.\n\n" +
      "\\textbf{" + CHON + " A.}\n",
    );
    expect(out.length).toBe(1);
    const expl = out[0]?.sourceExplanationTex ?? "";
    expect(expl).not.toContain("\\\\");
    expect(expl).toMatch(/D\u00f2ng m\u1ed9t\n+D\u00f2ng hai\./);
    expect(expl).toContain(CHON + " A.");
  });
});

describe("splitTexQuestions — lệnh ngắt trang rò vào lời giải (C8-B1-DE02 #22)", () => {
  test("\\\\newpage ở cuối lời giải (trước bảng đáp án) bị gỡ, lời giải giữ nguyên", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 22.} %[10.23|NB|C]\n" +
      "T\u00ednh $5 + 8 + 10$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\noindent\\textbf{" + LOI_GIAI + ".}\n" +
      "Theo quy t\u1eafc c\u1ed9ng, s\u1ed1 c\u00e1ch l\u1ef1a ch\u1ecdn m\u1ed9t \u0111\u1ec1 t\u00e0i l\u00e0 $5 + 8 + 10 = 23$ (c\u00e1ch).\n" +
      "\n\\dapAn{$23$}\n\n\\newpage\n",
    );
    expect(out.length).toBe(1);
    const expl = out[0]?.sourceExplanationTex ?? "";
    expect(expl).toContain("Theo quy t\u1eafc c\u1ed9ng");
    expect(expl).toContain("$5 + 8 + 10 = 23$ (c\u00e1ch).");
    expect(expl).not.toContain("newpage");
    expect(expl).not.toContain("pagebreak");
    expect(expl.trimEnd()).toMatch(/\(c\u00e1ch\)\.$/);
  });

  test("\\\\pagebreak[4] giữa lời giải và \\\\clearpage trong đề bài bị gỡ", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.}\n%[10.23|NB|C]\n" +
      "D\u00f2ng m\u1ed9t c\u1ee7a \u0111\u1ec1 b\u00e0i.\n\\clearpage\nD\u00f2ng hai c\u1ee7a \u0111\u1ec1 b\u00e0i.\n" +
      "\\choiceFour{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} D\u00f2ng m\u1ed9t.\n\\pagebreak[4]\nD\u00f2ng hai.\n\n" +
      "\\textbf{" + CHON + " A.}\n",
    );
    expect(out.length).toBe(1);
    const prompt = out[0]?.promptTex ?? "";
    expect(prompt).not.toContain("clearpage");
    expect(prompt).toContain("D\u00f2ng m\u1ed9t c\u1ee7a \u0111\u1ec1 b\u00e0i.");
    expect(prompt).toContain("D\u00f2ng hai c\u1ee7a \u0111\u1ec1 b\u00e0i.");
    const expl = out[0]?.sourceExplanationTex ?? "";
    expect(expl).not.toContain("pagebreak");
    expect(expl).toContain("D\u00f2ng m\u1ed9t.");
    expect(expl).toContain("D\u00f2ng hai.");
  });
});

describe("splitTexQuestions — lệnh chấm lửng/khoảng trắng ngoài vùng toán (C9-B2-DE02 #21)", () => {
  test("\\dots ngoài vùng toán thành …, \\dots trong $...$ giữ nguyên (đề bài)", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 21.} %[10.27|TH|C]\n" +
      "(v\u00ed d\u1ee5 4 qu\u00e2n 3 ho\u1eb7c 4 qu\u00e2n K, \\dots)''. T\u1eadp $\\{1; 2; \\dots; 9\\}$ c\u00f3 bao nhi\u00eau ph\u1ea7n t\u1eed?\n" +
      "\\choiceFour{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} " + CHON + " A.\n",
    );
    expect(out.length).toBe(1);
    const prompt = out[0]?.promptTex ?? "";
    expect(prompt).toContain("(v\u00ed d\u1ee5 4 qu\u00e2n 3 ho\u1eb7c 4 qu\u00e2n K, \u2026)''.");
    expect(prompt).not.toContain(", \\dots)");
    expect(prompt).toContain("$\\{1; 2; \\dots; 9\\}$");
  });

  test("\\quad và \\ldots trong lời giải ngoài vùng toán được đổi, \\cdots trong \\[...\\] giữ nguyên", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.}\n%[10.23|NB|C]\n" +
      "D\u00f2ng m\u1ed9t c\u1ee7a \u0111\u1ec1 b\u00e0i.\n" +
      "\\choiceFour{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} V\u00ec $A\\in (E)$ n\u00ean $y_0^2=1$ \\quad (1). V\u1eady \\ldots h\u1ebft. \\[S = 1 + \\cdots + n\\]\n" +
      "\\textbf{" + CHON + " A.}\n",
    );
    expect(out.length).toBe(1);
    const expl = out[0]?.sourceExplanationTex ?? "";
    expect(expl).toMatch(/\$y_0\^2=1\$\s+\(1\)\./);
    expect(expl).toContain("V\u1eady \u2026 h\u1ebft.");
    expect(expl).toContain("\\[S = 1 + \\cdots + n\\]");
    expect(expl).not.toContain("\\quad");
    expect(expl).not.toContain("\\ldots");
  });

  test("\\ldots trong phương án ngoài vùng toán thành … (câu Văn V-ACT)", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 8.} %[10.23|NB|C]\n" +
      "Ch\u1ecdn ph\u01b0\u01a1ng \u00e1n \u0111\u00fang.\n" +
      "\\choiceFour{Gi\u00e1. th\u00ec\\ldots}{V\u00ec\\ldots n\u00ean\\ldots}{$3$}{$4$}\n" +
      "\\textbf{" + LOI_GIAI + ":} " + CHON + " A.\n",
    );
    expect(out.length).toBe(1);
    const options = out[0]?.options ?? [];
    expect(options[0]).toContain("Gi\u00e1. th\u00ec\u2026");
    expect(options[1]).toContain("V\u00ec\u2026 n\u00ean\u2026");
    expect(options.join(" ")).not.toContain("\\ldots");
  });
});

// 5 lỗi parser bộ TAP 1 (K10, 07/12). Chuỗi tiếng Việt viết qua escape \u
// trong chuỗi thường (xem chú thích đầu file) — không dùng String.raw cho
// nguồn có tiếng Việt.
describe("splitTexQuestions — lỗi bộ TAP 1 (mã bài 10.0X, choice gọi nhiều lần, tiêu đề PHẦN, hình sau choice, enumerate trong đề MC)", () => {
  test("(a) mã bài có số 0 đệm %[10.01|NB|C] → 10.1, %[10.05] → 10.5, %[10.10] giữ nguyên", () => {
    const out1 = splitTexQuestions(mcSourceV2("%[10.01|NB|C]", ""));
    expect(out1[0]?.metaLessonCode).toBe("10.1");
    expect(out1[0]?.metaProblems).toEqual([]);
    const out5 = splitTexQuestions(mcSourceV2("%[10.05|TH|C]", ""));
    expect(out5[0]?.metaLessonCode).toBe("10.5");
    expect(out5[0]?.metaProblems).toEqual([]);
    const out7 = splitTexQuestions(mcSourceV2("%[10.07|NB|C]", ""));
    expect(out7[0]?.metaLessonCode).toBe("10.7");
    expect(out7[0]?.metaProblems).toEqual([]);
    const out10 = splitTexQuestions(mcSourceV2("%[10.10|NB|C]", ""));
    expect(out10[0]?.metaLessonCode).toBe("10.10");
    expect(out10[0]?.metaProblems).toEqual([]);
    const outBad = splitTexQuestions(mcSourceV2("%[10.09|NB|C]", ""));
    expect(outBad[0]?.metaLessonCode).toBe("10.9");
    expect(outBad[0]?.metaProblems).toEqual([]);
  });

  test("(b) \\choiceTwo 2 đối số gọi 2 lần thành MC đủ 4 phương án (C4-B1/B2)", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.}\n%[10.07|NB|C]\n" +
      "Cho hai \u0111i\u1ec3m $A, B$ ph\u00e2n bi\u1ec7t. X\u00e1c \u0111\u1ecbnh \u0111i\u1ec3m $M$ sao cho $\\overrightarrow{MA}+\\overrightarrow{MB}=\\vec{0}$.\n" +
      "\\par\\choiceTwo{\\textbf{A.} $M$ \u1edf v\u1ecb tr\u00ed b\u1ea5t k\u00ec.}{\\textbf{B.} $M$ l\u00e0 trung \u0111i\u1ec3m c\u1ee7a $AB$.}\n" +
      "\\choiceTwo{\\textbf{C.} Kh\u00f4ng t\u00ecm \u0111\u01b0\u1ee3c $M$.}{\\textbf{D.} $M$ n\u1eb1m tr\u00ean \u0111\u01b0\u1eddng trung tr\u1ef1c c\u1ee7a $AB$.}\n" +
      "\\noindent\\textbf{" + LOI_GIAI + "}\n" +
      "\\par\\noindent\\textbf{" + CHON + " B.}\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.options.length).toBe(4);
    expect(out[0]?.options[1]).toContain("trung \u0111i\u1ec3m");
    expect(out[0]?.sourceAnswerTex).toBe("B");
  });

  test("(b) \\choiceOne 1 đối số gọi 4 lần thành MC đủ 4 phương án (C4-B2)", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 5.}\n%[10.08|TH|C]\n" +
      "Cho hai \u0111i\u1ec3m $A, B$ ph\u00e2n bi\u1ec7t. X\u00e1c \u0111\u1ecbnh \u0111i\u1ec3m $M$ sao cho $\\overrightarrow{MA}+\\overrightarrow{MB}=\\vec{0}$.\n" +
      "\\choiceOne{A. $M$ \u1edf v\u1ecb tr\u00ed b\u1ea5t k\u00ec.}\n" +
      "\\choiceOne{B. $M$ l\u00e0 trung \u0111i\u1ec3m c\u1ee7a $AB$.}\n" +
      "\\choiceOne{C. Kh\u00f4ng t\u00ecm \u0111\u01b0\u1ee3c $M$.}\n" +
      "\\choiceOne{D. $M$ n\u1eb1m tr\u00ean \u0111\u01b0\u1eddng trung tr\u1ef1c c\u1ee7a $AB$.}\n" +
      "\\noindent\\textbf{" + LOI_GIAI + "}\n" +
      "\\par\\noindent\\textbf{" + CHON + " B.}\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.options.length).toBe(4);
    expect(out[0]?.options[0]).toContain("b\u1ea5t k\u00ec");
    expect(out[0]?.sourceAnswerTex).toBe("B");
  });

  test("(c) tiêu đề phần kèm \\textit{...} cùng dòng được nhận làm mục (C4-B3/B4/B5)", () => {
    const source =
      "\\noindent\\textbf{" + PHAN + " I. C\u00e2u tr\u1eafc nghi\u1ec7m nhi\u1ec1u ph\u01b0\u01a1ng \u00e1n l\u1ef1a ch\u1ecdn.} \\textit{Th\u00ed sinh tr\u1ea3 l\u1eddi t\u1eeb c\u00e2u 1 \u0111\u1ebfn c\u00e2u 12.}\n" +
      "\\noindent\\textbf{" + CAU + " 1.} $1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $1+1=2$.\n\n\\textbf{" + CHON + " A.}\n";
    const out = splitTexQuestions(source);
    expect(out.length).toBe(1);
    expect(out[0]?.section).toContain(PHAN + " I");
    expect(out[0]?.promptTex).not.toContain(PHAN);
  });

  test("(c) tiêu đề phần 2 dòng (\\large PHẦN II + dòng Thí sinh trả lời) ở cuối lời giải bị gỡ (C2-B1 #12/#16)", () => {
    const source =
      "\\noindent\\textbf{" + CAU + " 12.} $1+1$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $1+1=2$.\n\n\\textbf{" + CHON + " A.}\n\n" +
      "\\vspace{10pt}\n" +
      "\\noindent\\textbf{\\large " + PHAN + " II. C\u00e2u tr\u1eafc nghi\u1ec7m \u0111\u00fang sai.}\n" +
      "\\textit{Th\u00ed sinh tr\u1ea3 l\u1eddi t\u1eeb c\u00e2u 13 \u0111\u1ebfn c\u00e2u 16. Trong m\u1ed7i \u00fd a), b), c), d) \u1edf m\u1ed7i c\u00e2u, th\u00ed sinh ch\u1ecdn \u0111\u00fang ho\u1eb7c sai.}\n\n" +
      "\\vspace{6pt}\n" +
      "\\noindent\\textbf{" + CAU + " 13.} $2+2$ b\u1eb1ng bao nhi\u00eau?\n" +
      "\\choiceTwo{$3$}{$4$}{$5$}{$6$}\n" +
      "\\textbf{" + LOI_GIAI + ":} $2+2=4$.\n\n\\textbf{" + CHON + " B.}\n";
    const out = splitTexQuestions(source);
    expect(out.length).toBe(2);
    expect(out[0]?.sourceExplanationTex).not.toContain(PHAN);
    expect(out[0]?.sourceExplanationTex).not.toContain("Th\u00ed sinh");
    expect(out[0]?.sourceExplanationTex).not.toContain("vspace");
    expect(out[0]?.sourceExplanationTex).not.toContain("large");
    expect(out[0]?.sourceExplanationTex).toContain(CHON + " A.");
    expect(out[1]?.section).toContain(PHAN + " II");
    expect(out[1]?.detectedType).toBe("multiple_choice");
  });

  test("(d) hình TikZ sau \\choiceFour được giữ vào đề bài, không bị bỏ lặng (C5-B1-DE01 #1)", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.} %[10.11|VDT|C]\n" +
      "Cho h\u00ecnh ch\u1eef nh\u1eadt $ABCD$. G\u1ecdi $AL$ v\u00e0 $CI$ t\u01b0\u01a1ng \u1ee9ng l\u00e0 \u0111\u01b0\u1eddng cao c\u1ee7a c\u00e1c tam gi\u00e1c $ADB$ v\u00e0 $BCD$. Di\u1ec7n t\u00edch h\u00ecnh ch\u1eef nh\u1eadt (ch\u00ednh x\u00e1c \u0111\u1ebfn h\u00e0ng ph\u1ea7n tr\u0103m) l\u00e0:\n" +
      "\\choiceFour{$4{,}24$}{$2{,}242$}{$4{,}2$}{$4{,}2426$}\n" +
      "\\begin{center}\n\\begin{tikzpicture}[scale=1.2]\n\\draw (0,0) -- (3,0) -- (3,2) -- (0,2) -- cycle;\n\\end{tikzpicture}\n\\end{center}\n" +
      "\\noindent\\textit{L\u1eddi gi\u1ea3i.}\n" +
      "\\textbf{" + CHON + " A.}\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.options.length).toBe(4);
    expect(out[0]?.hasFigure).toBe(true);
    expect(out[0]?.promptTex).toContain("@@TIKZ@@");
    expect(out[0]?.promptTex).toContain("\\draw (0,0)");
    expect(out[0]?.sourceAnswerTex).toBe("A");
  });

  test("(e) đề MC liệt kê 4 mệnh đề trong enumerate rồi mới \\choiceFour → MC, đáp án B (C1-B3-DE03 #1)", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.}\n%[10.01|NB|C]\n" +
      "Trong c\u00e1c c\u00e2u sau, c\u00f3 bao nhi\u00eau c\u00e2u l\u00e0 m\u1ec7nh \u0111\u1ec1?\n" +
      "\\begin{enumerate}[label=\\alph*), leftmargin=1.8em, itemsep=1pt]\n" +
      "  \\item M\u1ea5y gi\u1edd r\u1ed3i?\n" +
      "  \\item Bu\u00f4n Ma Thu\u1ed9t l\u00e0 th\u00e0nh ph\u1ed1 c\u1ee7a \u0110\u1eafk L\u1eafk.\n" +
      "  \\item $2019$ l\u00e0 s\u1ed1 nguy\u00ean t\u1ed1.\n" +
      "  \\item L\u00e0m vi\u1ec7c \u0111i!\n" +
      "\\end{enumerate}\n" +
      "\\choiceFour\n  {$4$.}\n  {$2$.}\n  {$3$.}\n  {$1$.}\n" +
      "\\noindent\\textbf{" + LOI_GIAI + ".}\n" +
      "\\textbf{" + CHON + " B.}\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.options).toEqual(["$4$.", "$2$.", "$3$.", "$1$."]);
    expect(out[0]?.sourceAnswerTex).toBe("B");
    expect(out[0]?.metaLessonCode).toBe("10.1");
  });
});

describe("splitTexQuestions — tabular bọc hình TikZ (đề 177 Câu 2)", () => {
  const FIG1 =
    "\\begin{tikzpicture}[scale=0.85]\n\\draw (0,0) -- (3.6,0);\n\\node[below=4pt] at (1.8,0) {H\\u00ecnh 1};\n\\end{tikzpicture}";
  const FIG2 =
    "\\begin{tikzpicture}[scale=0.85]\n\\draw (0,0) -- (3.6,0);\n\\node[below=4pt] at (1.8,0) {H\\u00ecnh 2};\n\\end{tikzpicture}";

  test("(a) tabular 2x2 bọc 4 hình TikZ thành 4 hình riêng, không còn mã tabular thô (đề 177 Câu 2)", () => {
    const source =
      "\\noindent\\textbf{" + CAU + " 2.} %[10.11|TH|C]\n" +
      "Tr\\u00ean \\u0111\\u01b0\\u1eddng th\\u1eb3ng $MN$ l\\u1ea5y \\u0111i\\u1ec3m $P$ sao cho $\\overrightarrow{MN} = -3\\overrightarrow{MP}$. \\u0110i\\u1ec3m $P$ \\u0111\\u01b0\\u1ee3c x\\u00e1c \\u0111\\u1ecbnh \\u0111\\u00fang trong h\\u00ecnh v\\u1ebd n\\u00e0o sau \\u0111\\u00e2y?\n" +
      "\\begin{tabular}{cc}\n\n" +
      FIG1 + "\n\n&\n\n" + FIG2 + "\n\n\\\\[6pt]\n\n" +
      FIG1.replace("H\\u00ecnh 1", "H\\u00ecnh 3") + "\n\n&\n\n" + FIG2.replace("H\\u00ecnh 2", "H\\u00ecnh 4") + "\n\n\\end{tabular}\n" +
      "\\choiceFour{A. H\\u00ecnh 1.}{B. H\\u00ecnh 2.}{C. H\\u00ecnh 3.}{D. H\\u00ecnh 4.}\n" +
      "\\noindent\\textbf{" + LOI_GIAI + ".}\n" +
      "\\textbf{" + CHON + " B.}\n";
    const out = splitTexQuestions(source);
    expect(out.length).toBe(1);
    expect(out[0]?.detectedType).toBe("multiple_choice");
    expect(out[0]?.options.length).toBe(4);
    expect(out[0]?.hasFigure).toBe(true);
    expect(out[0]?.promptTex.match(/@@TIKZ@@/g)?.length).toBe(4);
    for (const label of ["H\\u00ecnh 1", "H\\u00ecnh 2", "H\\u00ecnh 3", "H\\u00ecnh 4"]) {
      expect(out[0]?.promptTex).toContain(label);
    }
    expect(out[0]?.promptTex).not.toContain("\\begin{tabular}");
    expect(out[0]?.promptTex).not.toContain("\\end{tabular}");
    expect(out[0]?.promptTex).not.toContain("[6pt]");
    expect(out[0]?.promptTex).not.toContain("&");
    expect(out[0]?.sourceAnswerTex).toBe("B");
  });

  test("(b) tabular dữ liệu thuần (không có TikZ) giữ nguyên để bộ vẽ bảng xử lý", () => {
    const source =
      "\\noindent\\textbf{" + CAU + " 1.}\\n%[10.06|NB|C]\\n" +
      "Cho b\\u1ea3ng s\\u1ed1 li\\u1ec7u sau. Gi\\u00e1 tr\\u1ecb trung b\\u00ecnh l\\u00e0 bao nhi\\u00eau?\\n" +
      "\\begin{tabular}{|c|c|c|}\n\\hline\n$x$ & $1$ & $2$ \\\\\n\\hline\n$n$ & $3$ & $4$ \\\\\n\\hline\n\\end{tabular}\n" +
      "\\choiceFour{$1$}{$2$}{$1{,}5$}{$3$}\n" +
      "\\noindent\\textbf{" + LOI_GIAI + ".}\n" +
      "\\textbf{" + CHON + " C.}\n";
    const out = splitTexQuestions(source);
    expect(out.length).toBe(1);
    expect(out[0]?.promptTex).toContain("\\begin{tabular}{|c|c|c|}");
    expect(out[0]?.promptTex).toContain("\\hline");
    expect(out[0]?.promptTex).toContain("$x$ & $1$ & $2$");
    expect(out[0]?.sourceAnswerTex).toBe("C");
  });

  test("(c) BBT TikZ trong 1 ô tabular, dấu \\\\ \\hline rò vào mã hình được gỡ để hình biên dịch được (đề 23 Câu 4)", () => {
    const bbt =
      "\\begin{tikzpicture}[>=Stealth] \\\\ \\hline\n" +
      "\\draw (0,0) rectangle (10.5,3.2); \\\\ \\hline\n" +
      "\\draw (1.5,0) -- (1.5,3.2); \\\\ \\hline\n" +
      "\\node at (0.75,2.8) {$x$}; \\\\ \\hline\n" +
      "\\end{tikzpicture}";
    const source =
      "\\noindent\\textbf{" + CAU + " 4.}\\n%[10.15|TH|C]\\n" +
      "Cho h\\u00e0m s\\u1ed1 b\\u1eadc ba $y=f(x)$ c\\u00f3 b\\u1ea3ng bi\\u1ebfn thi\\u00ean tr\\u00ean \\u0111o\\u1ea1n $[-1;2]$ nh\\u01b0 sau.\\n" +
      "\\begin{tabular}{|c|}\n\\hline\n\n \\\\ \\hline\n\n" +
      bbt + "\n \\\\ \\hline\n\n \\\\ \\hline\n\\end{tabular}\n" +
      "Gi\\u00e1 tr\\u1ecb l\\u1edbn nh\\u1ea5t c\\u1ee7a h\\u00e0m s\\u1ed1 \\u0111\\u00e3 cho tr\\u00ean \\u0111o\\u1ea1n $[-1;1]$ b\\u1eb1ng\n" +
      "\\choiceFour{$1$}{$5$}{$0$}{$4$}\n" +
      "\\noindent\\textbf{" + LOI_GIAI + ".}\n" +
      "\\textbf{" + CHON + " B.}\n";
    const out = splitTexQuestions(source);
    expect(out.length).toBe(1);
    expect(out[0]?.hasFigure).toBe(true);
    expect(out[0]?.promptTex).not.toContain("\\begin{tabular}");
    expect(out[0]?.promptTex).not.toContain("hline");
    expect(out[0]?.promptTex).toContain("\\draw (0,0) rectangle (10.5,3.2);");
    expect(out[0]?.promptTex).toContain("\\node at (0.75,2.8) {$x$};");
    expect(out[0]?.sourceAnswerTex).toBe("B");
  });
});

describe("tabularx → tabular (đề 206 Câu 96…; đề 209 Câu 83, 84)", () => {
  test("bảng dữ liệu tabularx thành tabular, cột X thành l, nội dung giữ nguyên", () => {
    const source =
      "\\begin{tabularx}{\\linewidth}{|l|X|}\n\\hline\n**\\u00dd** & **Gi\\u1ea3i chi ti\\u1ebft** \\\\ \\hline\na) \\u0110 & \\u0110\\u00fang \\\\ \\hline\n\\end{tabularx}";
    const out = convertTabularxToTabular(source);
    expect(out).toContain("\\begin{tabular}{|l|l|}");
    expect(out).toContain("\\end{tabular}");
    expect(out).not.toContain("tabularx");
    expect(out).not.toContain("\\linewidth");
    expect(out).toContain("a) \\u0110");
    expect(out).toContain("\\u0110\\u00fang");
  });

  test("đặc tả *{n}{X} và >{...}X đổi đúng, chữ trong >{...} giữ nguyên", () => {
    const out = convertTabularxToTabular("\\begin{tabularx}{\\textwidth}{*{2}{X}|>{\\centering}X|}x\\end{tabularx}");
    expect(out).toContain("\\begin{tabular}{*{2}{l}|>{\\centering}l|}");
    expect(out).not.toContain("tabularx");
  });

  test("tabularx bọc TikZ: đổi thành tabular rồi gỡ wrapper, giữ hình", () => {
    const source =
      "\\begin{tabularx}{\\linewidth}{c}\n" +
      "\\begin{tikzpicture}\n\\draw (0,0) rectangle (2,1);\n\\end{tikzpicture}\n" +
      "\\end{tabularx}";
    const out = stripTabularFigureWrappers(source);
    expect(out).toContain("\\begin{tikzpicture}");
    expect(out).toContain("\\draw (0,0) rectangle (2,1);");
    expect(out).not.toContain("tabularx");
    expect(out).not.toContain("\\begin{tabular}");
  });

  test("khối tabularx thiếu \\\\end thì giữ nguyên, không hỏng chữ", () => {
    const source = "M\\u1edf \\u0111\\u1ea7u \\begin{tabularx}{\\linewidth}{|l|X|} kh\\u00f4ng \\u0111\\u00f3ng";
    expect(convertTabularxToTabular(source)).toBe(source);
  });
});

describe("bộ lọc môn — từ khóa thống kê (CD06 P.III #23, xoài Keo)", () => {
  const base: ParsedTexQuestion = {
    promptTex:
      "B\u1ea1n \u00dat ghi l\u1ea1i kh\u1ed1i l\u01b0\u1ee3ng c\u1ee7a 100 qu\u1ea3 xo\u00e0i Keo. " +
      "Trong 100 qu\u1ea3 xo\u00e0i tr\u00ean c\u00f3 bao nhi\u00eau qu\u1ea3 c\u00f3 kh\u1ed1i l\u01b0\u1ee3ng l\u1edbn h\u01a1n " +
      "gi\u00e1 tr\u1ecb trung b\u00ecnh c\u1ee7a 100 qu\u1ea3 xo\u00e0i \u0111\u00f3?",
    options: [],
    hasFigure: true,
    raw: "",
    detectedType: "short_answer",
    levelHint: 3,
    sourceAnswerTex: "60",
    sourceAnswerSource: "",
    sourceExplanationTex: "",
    section: "",
    number: 23,
    sharedStemTex: "",
    metaLessonCode: "",
    metaLevel: null,
    metaVisibility: null,
    metaVideoRef: "",
    metaProblems: [],
  };
  test("câu xoài Keo có 'trung bình' được giữ lại làm Toán dù có 'khối lượng'", () => {
    expect(classifyNonMathTexQuestion(base)).toBeNull();
  });
  test("cùng câu mà không có 'trung bình' thì vẫn bị loại là Khoa học", () => {
    const without = { ...base, promptTex: base.promptTex.replace("trung b\u00ecnh", "chung") };
    expect(classifyNonMathTexQuestion(without)).toEqual({ subject: "Khoa h\u1ecdc" });
  });
});

describe("splitTexQuestions — \\newline trong bảng lời giải (CD01 Q99/Q100/Q126)", () => {
  test("\\newline ngoài vùng toán thành xuống dòng thật, không còn chữ thô", () => {
    const out = splitTexQuestions(tfSource(
      "\\begin{tabular}{|l|l|}\n\\hline\n**\\u00dd** & **Gi\\u1ea3i chi ti\\u1ebft** \\\\ \\hline\n" +
      "a) \\u0110\\u00fang. & Text one \\newline text two. \\\\ \\hline\n" +
      "b) Sai. & Line one \\newline line two \\newline line three. \\\\ \\hline\n\\end{tabular}\n",
    ));
    expect(out.length).toBe(1);
    const expl = out[0]?.sourceExplanationTex ?? "";
    expect(expl).not.toContain("\\newline");
    expect(expl).toContain("Text one \ntext two.");
    expect(expl).toContain("Line one \nline two \nline three.");
    expect(expl).toContain("\\begin{tabular}");
  });

  test("\\newline trong \\[...\\] giữ nguyên (vùng toán được bảo vệ)", () => {
    const out = splitTexQuestions(tfSource(
      "a) \\u0110\\u00fang. \\[x = 1 \\newline y = 2\\] b) Sai. c) \\u0110\\u00fang. d) Sai.\n",
    ));
    expect(out.length).toBe(1);
    const expl = out[0]?.sourceExplanationTex ?? "";
    expect(expl).toContain("\\[x = 1 \\newline y = 2\\]");
  });

  test("\\newline trong đề bài thành xuống dòng thật", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.} %[10.1|NB|C]\n" +
      "D\u00f2ng m\u1ed9t \\newline d\u00f2ng hai.\n" +
      "\\choiceFour{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} " + CHON + " A.\n",
    );
    expect(out.length).toBe(1);
    const prompt = out[0]?.promptTex ?? "";
    expect(prompt).not.toContain("\\newline");
    expect(prompt).toContain("D\u00f2ng m\u1ed9t\nd\u00f2ng hai.");
  });
});

// Đáp án Đ/S trong bảng tabular (bộ DE REN CUOI BAI, 07/12): lời giải đặt
// bảng đáp án ngay sau "Lời giải." thay vì viết dòng "a) ĐÚNG." — mẫu
// dòng cũ không khớp vì phán quyết nằm trong ô khác (cách nhau bằng "&")
// và chữ a) nằm trong \textbf{...}. Chuỗi tiếng Việt viết qua escape \u
// (xem chú thích đầu file).
describe("splitTexQuestions — đáp án Đ/S trong bảng tabular", () => {
  test("một hàng trơn 'a) Đúng & b) ...' đọc đủ 4 ý (DRCC C6)", () => {
    const out = splitTexQuestions(tfSource(
      "\\begin{tabular}{|c|c|c|c|}\n\\hline\na) " + DUNG_LO + " & b) " + DUNG_LO + " & c) " + SAI_LO + " & d) " + SAI_LO + " \\\\ \\hline\n\\end{tabular}\n",
    ));
    expect(out[0]?.detectedType).toBe("true_false");
    expect(out[0]?.sourceAnswerTex).toBe("\u0110\u0110SS");
  });

  test("một hàng đậm '\\textbf{a)} Đúng & ...' đọc đủ 4 ý (DRCC C8/C9)", () => {
    const out = splitTexQuestions(tfSource(
      "\\begin{tabular}{|c|c|c|c|}\n\\hline\n\\textbf{a)} " + DUNG_LO + " & \\textbf{b)} " + SAI_LO + " & \\textbf{c)} " + DUNG_LO + " & \\textbf{d)} " + SAI_LO + " \\\\ \\hline\n\\end{tabular}\n",
    ));
    expect(out[0]?.detectedType).toBe("true_false");
    expect(out[0]?.sourceAnswerTex).toBe("\u0110S\u0110S");
  });

  test("hai hàng 'Câu & a) & b) & c) & d)' + 'Đáp án & Đúng & ...' đọc đủ 4 ý (CD03)", () => {
    const out = splitTexQuestions(tfSource(
      "\\begin{tabular}{|c|c|c|c|c|}\n\\hline\nC\u00e2u & a) & b) & c) & d) \\\\ \\hline\n\u0110\u00e1p \u00e1n & " + DUNG_LO + " & " + DUNG_LO + " & " + DUNG_LO + " & " + SAI_LO + " \\\\ \\hline\n\\end{tabular}\n",
    ));
    expect(out[0]?.detectedType).toBe("true_false");
    expect(out[0]?.sourceAnswerTex).toBe("\u0110\u0110\u0110S");
  });

  test("bảng dữ liệu không có hàng đáp án thì không bịa đáp án (phụ lục kiểu cột số + chữ cái cũng vậy)", () => {
    const out = splitTexQuestions(tfSource(
      "\\begin{tabular}{|c|c|c|}\n\\hline\n$1$ & $2$ \\\\ \\hline\n$3$ & $4$ \\\\ \\hline\n\\end{tabular}\n" +
      "\\begin{tabular}{|*{4}{c|}}\n\\hline\n\\textbf{1} & \\textbf{2} & \\textbf{3} & \\textbf{4} \\\\ \\hline\nD & B & C & A \\\\ \\hline\n\\end{tabular}\n" +
      "a) $1+1=2$.\nb) $1+1=3$.\nc) $2+2=4$.\nd) $2+2=5$.\n",
    ));
    expect(out[0]?.detectedType).toBe("true_false");
    expect(out[0]?.sourceAnswerTex).toBe("");
  });
});

// Ghi chú % giữa dòng (đề 227, 07/12): "% CẢNH BÁO: ..." nằm giữa dòng
// trong lời giải không bị cắt vì stripTexCommentLines cũ chỉ gỡ dòng
// thuần %. Theo ngữ nghĩa TeX, % không escape bắt đầu ghi chú tới cuối
// dòng; "\%" là ký tự phần trăm, giữ nguyên.
describe("splitTexQuestions — ghi chú % giữa dòng", () => {
  test("'% CẢNH BÁO:' giữa dòng lời giải bị cắt, '50\\%' và '\\textbf{Chọn A.}' giữ nguyên ý", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.} $m\\ge 1$ th\u00ec ph\u01b0\u01a1ng tr\u00ecnh c\u00f3 nghi\u1ec7m?\n" +
      "\\choiceTwo{$1$}{$2$}{$3$}{$4$}\n" +
      "\\noindent\\textbf{L\u1eddi gi\u1ea3i.}\n" +
      "V\u1edbi $m\\ge 1$ th\u00ec \\textbf{" + CHON + " A.} % C\u1ea2NH B\u00c1O: Ph\u01b0\u01a1ng \u00e1n A v\u00e0 C tr\u00f9ng nhau.\n" +
      "X\u00e1c su\u1ea5t l\u00e0 $50\\%$.\n" +
      "% D\u00f2ng ghi ch\u00fa thu\u1ea7n.\n",
    );
    expect(out.length).toBe(1);
    expect(out[0]?.sourceAnswerTex).toBe("A");
    const expl = out[0]?.sourceExplanationTex ?? "";
    expect(expl).not.toContain("C\u1ea2NH B\u00c1O");
    expect(expl).not.toContain("D\u00f2ng ghi ch\u00fa thu\u1ea7n");
    expect(expl).toContain("50\\%");
    expect(expl).toContain(CHON + " A.");
  });

  test("'% ghi chú' giữa dòng đề bài bị cắt", () => {
    const out = splitTexQuestions(
      "\\noindent\\textbf{" + CAU + " 1.} %[10.1|NB|C]\n" +
      "T\u00ednh $1+1$. % ghi ch\u00fa th\u1eeba \u1edf cu\u1ed1i \u0111\u1ec1.\n" +
      "\\choiceFour{$2$}{$3$}{$4$}{$5$}\n" +
      "\\textbf{" + LOI_GIAI + ":} " + CHON + " A.\n",
    );
    expect(out.length).toBe(1);
    const prompt = out[0]?.promptTex ?? "";
    expect(prompt).not.toContain("ghi ch\u00fa");
    expect(prompt).toContain("T\u00ednh $1+1$.");
  });

  test("'\\\\% ' (ngắt hàng rồi ghi chú) vẫn cắt từ % trở đi", () => {
    const out = splitTexQuestions(tfSource(
      "a) " + DUNG_UP + ". b) " + SAI_UP + ". c) " + DUNG_UP + ". d) " + SAI_UP + ".\n" +
      "H\u00e0ng 1 \\\\% ghi ch\u00fa sau ng\u1eaft h\u00e0ng.\n",
    ));
    expect(out[0]?.detectedType).toBe("true_false");
    const expl = out[0]?.sourceExplanationTex ?? "";
    expect(expl).not.toContain("ghi ch\u00fa");
    expect(expl).toContain("H\u00e0ng 1");
  });
});

describe("splitTexQuestions — đề chung (shared stem) nuôi nhiều câu", () => {
  // Khối KTTTL5 thật: "Dựa vào thông tin dưới đây để trả lời các câu
  // hỏi từ 72 đến 74" + "Cho hàm số $y = x^3 + x^2 + mx + 1$." nằm ở
  // cuối lời giải Câu 71. Câu 72/74 thiếu đề chung là thành câu cụt.
  const DUA_VAO = "D\u1ef1a v\u00e0o th\u00f4ng tin d\u01b0\u1edbi \u0111\u00e2y \u0111\u1ec3 tr\u1ea3 l\u1eddi c\u00e1c c\u00e2u h\u1ecfi t\u1eeb";
  const DEN = "\u0111\u1ebfn";
  const HAM_SO = "Cho h\u00e0m s\u1ed1 $y = x^3 + x^2 + mx + 1$.";
  const header = (start: number, end: number) => `${DUA_VAO} ${start} ${DEN} ${end}`;
  const loigiai = (body: string) => `\\loigiai{${body}}`;
  const cau = (n: number, prompt: string, answer: string) =>
    `\\textbf{${CAU} ${n}.} ${prompt}\n\\choice{$1$}{$2$}{$3$}{$4$}\n${loigiai(`${CHON} ${answer}.`)}\n`;

  test("khối in nghiêng ở cuối lời giải câu trước gắn cho Câu 72–74, không lưu dòng tiêu đề", () => {
    const source =
      `\\textbf{${CAU} 71.} H\u00e0m s\u1ed1 $y=x^2$. T\u00ecm \u0111\u1ea1o h\u00e0m.\n` +
      `${loigiai(`L\u1eddi gi\u1ea3i c\u00e2u 71. \\textit{${header(72, 74)}}\n\n${HAM_SO}`)}\n` +
      cau(72, "Khi $m = 0$, h\u00e0m s\u1ed1 ngh\u1ecbch bi\u1ebfn tr\u00ean kho\u1ea3ng n\u00e0o?", "A") +
      cau(73, `${HAM_SO} H\u00e0m s\u1ed1 \u0111\u1ed3ng bi\u1ebfn tr\u00ean kho\u1ea3ng n\u00e0o?`, "B") +
      cau(74, "Gi\u00e1 tr\u1ecb l\u1edbn nh\u1ea5t c\u1ee7a h\u00e0m s\u1ed1 l\u00e0 bao nhi\u00eau?", "C");
    const out = splitTexQuestions(source);
    expect(out.length).toBe(4);
    // Khối đề chung bị cắt khỏi lời giải câu 71, chỉ còn lời giải riêng.
    expect(out[0]?.sourceExplanationTex).toContain("L\u1eddi gi\u1ea3i c\u00e2u 71");
    expect(out[0]?.sourceExplanationTex).not.toContain(DUA_VAO);
    expect(out[0]?.sourceExplanationTex).not.toContain(HAM_SO);
    // Cả ba câu trong nhóm đều mang đề chung, chỉ NỘI DUNG đề chung.
    expect(out[1]?.sharedStemTex).toBe(HAM_SO);
    expect(out[2]?.sharedStemTex).toBe(HAM_SO);
    expect(out[3]?.sharedStemTex).toBe(HAM_SO);
    expect(out[1]?.sharedStemTex).not.toContain(DUA_VAO);
    // Đề bài câu 72 giữ nguyên, không bị nuốt mất.
    expect(out[1]?.promptTex).toContain("Khi $m = 0$");
  });

  test("khối in đậm \\textbf cũng nhận diện được", () => {
    const source =
      `\\textbf{${CAU} 1.} C\u00e2u m\u1edf \u0111\u1ea7u.\n` +
      `${loigiai(`L\u1eddi gi\u1ea3i. \\textbf{${header(2, 3)}}\n\n${HAM_SO}`)}\n` +
      cau(2, "C\u00e2u 2?", "A") +
      cau(3, "C\u00e2u 3?", "B");
    const out = splitTexQuestions(source);
    expect(out.length).toBe(3);
    expect(out[1]?.sharedStemTex).toBe(HAM_SO);
    expect(out[2]?.sharedStemTex).toBe(HAM_SO);
    expect(out[0]?.sharedStemTex).toBe("");
  });

  test("khối đứng trước câu đầu tiên của đề (preamble) vẫn gắn được", () => {
    const source =
      `${header(1, 2)}\n\n${HAM_SO}\n` +
      cau(1, "C\u00e2u 1?", "A") +
      cau(2, "C\u00e2u 2?", "B") +
      cau(3, "C\u00e2u 3?", "C");
    const out = splitTexQuestions(source);
    expect(out.length).toBe(3);
    expect(out[0]?.sharedStemTex).toBe(HAM_SO);
    expect(out[1]?.sharedStemTex).toBe(HAM_SO);
    expect(out[2]?.sharedStemTex).toBe("");
  });

  test("khoảng không có câu nào trong đề thì không gắn, báo không chắc để duyệt tay", () => {
    const source =
      `\\textbf{${CAU} 1.} C\u00e2u m\u1edf \u0111\u1ea7u.\n` +
      `${loigiai(`L\u1eddi gi\u1ea3i. \\textit{${header(90, 92)}}\n\n${HAM_SO}`)}\n` +
      cau(2, "C\u00e2u 2?", "A") +
      cau(3, "C\u00e2u 3?", "B");
    const { questions, blocks } = splitTexQuestionsWithStems(source);
    expect(questions.every((q) => q.sharedStemTex === "")).toBe(true);
    expect(blocks.length).toBe(1);
    expect(blocks[0]?.start).toBe(90);
    expect(blocks[0]?.end).toBe(92);
    expect(blocks[0]?.uncertain).toBeTruthy();
    // Khối không chắc thì để nguyên trong lời giải câu trước, không cắt.
    expect(questions[0]?.sourceExplanationTex).toContain(HAM_SO);
  });

  test("hai khối trùng câu thì khối đầu thắng, khối sau không ghi đè", () => {
    const source =
      `\\textbf{${CAU} 1.} C\u00e2u m\u1edf \u0111\u1ea7u.\n` +
      `${loigiai(`L\u1eddi gi\u1ea3i. \\textit{${header(2, 3)}}\n\n${HAM_SO}`)}\n` +
      cau(2, "C\u00e2u 2?", "A") +
      // Lời giải câu 2 mở thêm khối 3–4 với đề chung khác.
      `\\textbf{${CAU} 3.} C\u00e2u 3?\n\\choice{$1$}{$2$}{$3$}{$4$}\n${loigiai(`${CHON} A. \\textit{${header(3, 4)}}\n\nCho h\u00e0m s\u1ed1 kh\u00e1c.`)}` +
      cau(4, "C\u00e2u 4?", "B");
    const { questions, blocks } = splitTexQuestionsWithStems(source);
    expect(questions[1]?.sharedStemTex).toBe(HAM_SO);
    expect(questions[2]?.sharedStemTex).toBe(HAM_SO);
    expect(questions[3]?.sharedStemTex).toBe("");
    expect(blocks.filter((b) => b.uncertain).length).toBe(1);
  });

  test("cụm 'Dựa vào bảng…' trong lời giải không phải tiêu đề nhóm thì không nhận nhầm", () => {
    const source =
      cau(1, "C\u00e2u 1?", "A") +
      `\\textbf{${CAU} 2.} C\u00e2u 2?\n\\choice{$1$}{$2$}{$3$}{$4$}\n${loigiai(`D\u1ef1a v\u00e0o b\u1ea3ng bi\u1ebfn thi\u00ean suy ra ${CHON} B.`)}`;
    const out = splitTexQuestions(source);
    expect(out.length).toBe(2);
    expect(out[0]?.sharedStemTex).toBe("");
    expect(out[1]?.sharedStemTex).toBe("");
    expect(out[1]?.sourceExplanationTex).toContain("b\u1ea3ng bi\u1ebfn thi\u00ean");
  });

  // Dạng "trả lời từ câu X đến câu Y" (không có "các câu hỏi") — vd nhóm
  // đọc hiểu DeOnTap 21–25, 26–30 (follow-up 08/12): trước đây không
  // nhận diện nên đề chung dính ở cuối lời giải câu trước.
  test("dạng 'trả lời từ câu X đến câu Y' cũng gắn được cho cả nhóm", () => {
    const VAN_MIEU = "Bia \u0111\u00e1 \u0111\u1eb7t t\u1ea1i khu di t\u00edch V\u0103n Mi\u1ebfu.";
    const headerTuCau = (start: number, end: number) =>
      `D\u1ef1a v\u00e0o th\u00f4ng tin d\u01b0\u1edbi \u0111\u00e2y \u0111\u1ec3 tr\u1ea3 l\u1eddi t\u1eeb c\u00e2u ${start} \u0111\u1ebfn c\u00e2u ${end}`;
    const source =
      `\\textbf{${CAU} 20.} C\u00e2u m\u1edf \u0111\u1ea7u.\n` +
      `${loigiai(`L\u1eddi gi\u1ea3i c\u00e2u 20. \\textit{${headerTuCau(21, 25)}}\n\n${VAN_MIEU}`)}\n` +
      cau(21, "C\u00e2u 21?", "A") +
      cau(22, "C\u00e2u 22?", "B") +
      cau(23, "C\u00e2u 23?", "C") +
      cau(24, "C\u00e2u 24?", "A") +
      cau(25, "C\u00e2u 25?", "B");
    const out = splitTexQuestions(source);
    expect(out.length).toBe(6);
    expect(out[0]?.sourceExplanationTex).toContain("L\u1eddi gi\u1ea3i c\u00e2u 20");
    expect(out[0]?.sourceExplanationTex).not.toContain(VAN_MIEU);
    for (let i = 1; i <= 5; i += 1) {
      expect(out[i]?.sharedStemTex).toBe(VAN_MIEU);
    }
  });

  test("dạng 'trả lời từ câu X đến câu Y' có dấu ':' cuối tiêu đề vẫn gắn được", () => {
    const VAN_MIEU = "Bia \u0111\u00e1 \u0111\u1eb7t t\u1ea1i khu di t\u00edch V\u0103n Mi\u1ebfu.";
    const headerTuCau = (start: number, end: number) =>
      `D\u1ef1a v\u00e0o th\u00f4ng tin d\u01b0\u1edbi \u0111\u00e2y \u0111\u1ec3 tr\u1ea3 l\u1eddi t\u1eeb c\u00e2u ${start} \u0111\u1ebfn c\u00e2u ${end}:`;
    const source =
      `\\textbf{${CAU} 20.} C\u00e2u m\u1edf \u0111\u1ea7u.\n` +
      `${loigiai(`L\u1eddi gi\u1ea3i c\u00e2u 20. ${headerTuCau(21, 22)}\n\n${VAN_MIEU}`)}\n` +
      cau(21, "C\u00e2u 21?", "A") +
      cau(22, "C\u00e2u 22?", "B");
    const out = splitTexQuestions(source);
    expect(out.length).toBe(3);
    expect(out[1]?.sharedStemTex).toBe(VAN_MIEU);
    expect(out[2]?.sharedStemTex).toBe(VAN_MIEU);
    expect(out[1]?.sharedStemTex).not.toContain(":");
  });

  test("tiêu đề kết thúc bằng dấu '.' thì dấu '.' không dính vào đề chung", () => {
    const GOM = "(1) N\u00f3i \u0111\u1ebfn g\u1ed1m m\u1ef9 ngh\u1ec7 Bi\u00ean H\u00f2a.";
    const headerTuCau = (start: number, end: number) =>
      `D\u1ef1a v\u00e0o th\u00f4ng tin d\u01b0\u1edbi \u0111\u00e2y \u0111\u1ec3 tr\u1ea3 l\u1eddi t\u1eeb c\u00e2u ${start} \u0111\u1ebfn c\u00e2u ${end}.`;
    const source =
      `\\textbf{${CAU} 25.} C\u00e2u m\u1edf \u0111\u1ea7u.\n` +
      `${loigiai(`L\u1eddi gi\u1ea3i c\u00e2u 25. ${headerTuCau(26, 27)}\n\n${GOM}`)}\n` +
      cau(26, "C\u00e2u 26?", "A") +
      cau(27, "C\u00e2u 27?", "B");
    const out = splitTexQuestions(source);
    expect(out.length).toBe(3);
    expect(out[1]?.sharedStemTex).toBe(GOM);
    expect(out[2]?.sharedStemTex).toBe(GOM);
    expect(out[1]?.sharedStemTex.startsWith(".")).toBe(false);
  });

  test("dòng giữ chỗ '(Chưa có đáp án trong file gốc.)' ở cuối đề chung bị gỡ", () => {
    const DOAN = "\u0110o\u1ea1n v\u0103n \u0111\u1ecdc hi\u1ec3u ng\u1eafn.";
    const headerTuCau = (start: number, end: number) =>
      `D\u1ef1a v\u00e0o th\u00f4ng tin d\u01b0\u1edbi \u0111\u00e2y \u0111\u1ec3 tr\u1ea3 l\u1eddi t\u1eeb c\u00e2u ${start} \u0111\u1ebfn c\u00e2u ${end}`;
    const source =
      `\\textbf{${CAU} 20.} C\u00e2u m\u1edf \u0111\u1ea7u.\n` +
      `${loigiai(`L\u1eddi gi\u1ea3i c\u00e2u 20. ${headerTuCau(21, 22)}\n\n${DOAN}\n\n(Ch\u01b0a c\u00f3 \u0111\u00e1p \u00e1n trong file g\u1ed1c.)`)}\n` +
      cau(21, "C\u00e2u 21?", "A") +
      cau(22, "C\u00e2u 22?", "B");
    const out = splitTexQuestions(source);
    expect(out.length).toBe(3);
    expect(out[1]?.sharedStemTex).toBe(DOAN);
    expect(out[2]?.sharedStemTex).toBe(DOAN);
    expect(out[1]?.sharedStemTex).not.toContain("Ch\u01b0a c\u00f3");
  });
});
