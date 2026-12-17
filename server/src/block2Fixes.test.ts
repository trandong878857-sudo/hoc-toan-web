import { describe, expect, test } from "bun:test";
import { aiPreprocessTexExam, sanitizeTexMathDelimiters, type AiRunnerFn } from "./texAiPreprocess";
import { analyzeTexExam, extractSafePreambleDefs, injectPreambleDefsIntoTikzBlocks } from "./texShuffler";
import { buildTikzFigureTex } from "./tikzImage";

describe("KHỐI 2 — Sanitizer công thức, TikZ Preamble & khôi phục hình vault", () => {
  test("sanitizeTexMathDelimiters sửa dấu $ thiếu và bọc công thức trần chuẩn xác", () => {
    const s1 = sanitizeTexMathDelimiters("Hàm số đồng biến trên khoảng $(-2; 2).");
    expect(s1).toBe("Hàm số đồng biến trên khoảng $(-2; 2)$.");

    const s2 = sanitizeTexMathDelimiters(String.raw`Đường thẳng d \parallel c và \displaystyle\lim_{x \to 1} \frac{x^2-1}{x-1} = 2.`);
    expect(s2).toContain(String.raw`$d \parallel c$`);
    expect(s2).toContain(" và ");
    expect(s2).toContain(String.raw`$\displaystyle\lim_{x \to 1} \frac{x^2-1}{x-1} = 2$`);

    const s3 = sanitizeTexMathDelimiters("Xét điểm c_i và giá trị a_{i+1} tại x_0.");
    expect(s3).toContain("$c_i$");
    expect(s3).toContain("$a_{i+1}$");
    expect(s3).toContain("$x_0$");
  });

  test("extractSafePreambleDefs & injectPreambleDefsIntoTikzBlocks chèn màu & style vào từng khối TikZ", () => {
    const tex = String.raw`\documentclass{article}
\usepackage{xcolor,tikz}
\definecolor{hlkblue}{HTML}{1D4ED8}
\colorlet{hlklight}{hlkblue!20}
\tikzset{myaxis/.style={->,thick,hlkblue}}
\tikzstyle{dot}=[circle,fill=hlkblue];
\input{/etc/passwd}
\begin{document}
\begin{ex}
Cho đồ thị:
\begin{tikzpicture}[scale=0.8]
  \draw[myaxis] (0,0) -- (2,0);
\end{tikzpicture}
Chọn đáp án:
\choice{\True $1$}{$2$}{$3$}{$4$}
\end{ex}
\end{document}`;

    const defs = extractSafePreambleDefs(tex.split("\\begin{document}")[0] ?? "");
    expect(defs).toContain("\\definecolor{hlkblue}{HTML}{1D4ED8}");
    expect(defs).toContain("\\colorlet{hlklight}{hlkblue!20}");
    expect(defs).toContain("\\tikzset{myaxis/.style={->,thick,hlkblue}}");
    expect(defs).toContain("\\tikzstyle{dot}=[circle,fill=hlkblue];");
    expect(defs).not.toContain("\\input");

    const injected = injectPreambleDefsIntoTikzBlocks(tex, defs);
    expect(injected).toContain("\\begin{tikzpicture}[scale=0.8]\n\\definecolor{hlkblue}{HTML}{1D4ED8}");

    const analyzed = analyzeTexExam(tex, "de-mau-hlk.tex");
    const stem = analyzed.parts[0]?.questions[0]?.stem ?? "";
    expect(stem).toContain("\\definecolor{hlkblue}{HTML}{1D4ED8}");
    expect(stem).toContain("\\tikzset{myaxis/.style={->,thick,hlkblue}}");
  });

  test("buildTikzFigureTex nạp sẵn xcolor, pgfplots, mathrsfs và tkz-tab/tkz-euclide khi cần", () => {
    const out1 = buildTikzFigureTex("\\begin{tikzpicture}\\draw (0,0)--(1,1);\\end{tikzpicture}");
    expect(out1).toContain("\\usepackage{xcolor}");
    expect(out1).toContain("\\usepackage{pgfplots}");
    expect(out1).toContain("\\pgfplotsset{compat=1.18}");
    expect(out1).toContain("\\usepackage{mathrsfs}");

    const out2 = buildTikzFigureTex("\\begin{tikzpicture}\\tkzTabInit{$x$/1}{$0$,$1$}\\end{tikzpicture}");
    expect(out2).toContain("\\usepackage{tkz-tab}");

    const out3 = buildTikzFigureTex("\\begin{tikzpicture}\\tkzDefPoint(0,0){A}\\tkzDrawPoint(A)\\end{tikzpicture}");
    expect(out3).toContain("\\usepackage{tkz-euclide}");
  });

  test("aiPreprocessTexExam tự khôi phục hình TikZ nếu AI bỏ sót %%HTGRAPH_k%% và không lộ mã nội bộ ra notes", async () => {
    const tex = String.raw`\documentclass{article}
\definecolor{hlkblue}{HTML}{1D4ED8}
\begin{document}
\begin{tikzpicture}
  \draw[hlkblue] (0,0) -- (2,1) node[above] {$A$};
\end{tikzpicture}
Câu 1) Tìm giá trị lớn nhất trên khoảng $(-2; 2).
A. 1
B. 2
C. 3
D. 4
\end{document}`;

    const mockAi: AiRunnerFn = async () =>
      ({
        examCode: "709",
        notes: ["Đã ghép %%HTGRAPH_0%% vào stemTex của câu 1."],
        questions: [
          {
            kind: "mcq",
            // Giả lập AI quên chèn %%HTGRAPH_0%% và quên đóng dấu $
            stemTex: "Tìm giá trị lớn nhất trên khoảng $(-2; 2).",
            optionsTex: ["$1$", "$2$", "$3$", "$4$"],
            answer: "B",
            answerOrigin: "ai_solved",
            aiHint: "Kiểm tra đồ thị thấy GTLN bằng 2.",
          },
        ],
      }) as any;

    const res = await aiPreprocessTexExam({
      ctx: {} as any,
      texSource: tex,
      fileName: "test.tex",
      mode: "full_normalize",
      aiRunner: mockAi,
    });

    expect(res.analysis.total_images).toBe(1);
    const stem = res.analysis.parts[0]?.questions[0]?.stem ?? "";
    expect(stem).toContain("\\begin{tikzpicture}");
    expect(stem).toContain("\\definecolor{hlkblue}{HTML}{1D4ED8}");
    expect(stem).toContain("khoảng $(-2; 2)$.");
    const allWarnText = (res.analysis.warnings ?? []).join("\n");
    expect(allWarnText).not.toContain("%%HTGRAPH_");
    expect(allWarnText).not.toContain("stemTex");
  });
});
