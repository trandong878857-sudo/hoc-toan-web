import { describe, expect, test } from "bun:test";
import katex from "katex";
import { normalizeEscapedNewlines, parseMathTextSegments } from "./MathText";
import { stripCasioDisclaimerPrefix } from "./CasioPracticeLab";
import { normalizeFormulaSummaryTex } from "./AdaptiveWrongHelp";
import { stripChoiceLabelPrefix } from "./SharedFrameView";

function assertAllMathRendersWithKatex(input: string) {
  const segs = parseMathTextSegments(input, false);
  const mathSegs = segs.filter((s) => s.kind === "math");
  const textJoined = segs.filter((s) => s.kind === "text").map((s) => s.value).join("");
  expect(textJoined).not.toContain("\\quad");
  expect(textJoined).not.toContain("\\qquad");
  expect(textJoined).not.toContain("\\mathbb");
  expect(textJoined).not.toContain("\\in");
  for (const m of mathSegs) {
    const html = katex.renderToString(m.value, {
      displayMode: m.display,
      throwOnError: true,
      strict: "warn",
    });
    expect(html).toContain("katex");
  }
  return { segs, mathSegs, textJoined };
}

describe("MathText & AdaptiveWrongHelp LaTeX leak protection", () => {
  test("Sample 1: Vietnamese prose with inline $...$ renders cleanly without breaking diacritics", () => {
    const s1a = "Viết nhầm dấu trừ số dư thành $3n-2$ thay vì $3(n-1)+2=3n-1$";
    const r1a = assertAllMathRendersWithKatex(s1a);
    expect(r1a.mathSegs.map((m) => m.value)).toEqual(["3n-2", "3(n-1)+2=3n-1"]);
    expect(r1a.textJoined).toBe("Viết nhầm dấu trừ số dư thành  thay vì ");

    const s1b = "Thử $n=1$: $3(1)-2=1$ (chia $3$ dư $1$)";
    const r1b = assertAllMathRendersWithKatex(s1b);
    expect(r1b.mathSegs.map((m) => m.value)).toEqual(["n=1", "3(1)-2=1", "3", "1"]);
    expect(r1b.textJoined).toBe("Thử :  (chia  dư )");
  });

  test("Sample 2a: partially wrapped formula with \\quad renders 100% via KaTeX with zero raw \\quad", () => {
    const raw = String.raw`u_n = u_1 + (n-1)d = 2 + 3(n-1) = 3n - 1 \quad $(n \in \mathbb{N}^*)$`;
    const rDirect = assertAllMathRendersWithKatex(raw);
    expect(rDirect.mathSegs.length).toBe(2);
    expect(rDirect.mathSegs[0]!.value).toBe("u_n = u_1 + (n-1)d = 2 + 3(n-1) = 3n - 1");
    expect(rDirect.mathSegs[1]!.value).toBe(String.raw`(n \in \mathbb{N}^*)`);

    const normalized = normalizeFormulaSummaryTex(raw);
    expect(normalized).toBe(String.raw`$u_n = u_1 + (n-1)d = 2 + 3(n-1) = 3n - 1 \quad (n \in \mathbb{N}^*)$`);
    const rNorm = assertAllMathRendersWithKatex(normalized);
    expect(rNorm.mathSegs.length).toBe(1);
  });

  test("Sample 2b: completely unwrapped formula with \\quad (n \\in \\mathbb{N}^*) renders cleanly", () => {
    const raw = String.raw`u_n = u_1 + (n-1)d = 2 + 3(n-1) = 3n - 1 \quad (n \in \mathbb{N}^*)`;
    const rDirect = assertAllMathRendersWithKatex(raw);
    expect(rDirect.mathSegs.length).toBe(1);
    expect(rDirect.mathSegs[0]!.value).toBe(raw);

    const normalized = normalizeFormulaSummaryTex(raw);
    expect(normalized).toBe(`$${raw}$`);
    assertAllMathRendersWithKatex(normalized);
  });

  test("Mixed Vietnamese prose and bare math formulas never break Vietnamese text", () => {
    const mixed = "Cho cấp số cộng u_n = u_1 + (n-1)d với d \\ge 2 và đường thẳng d \\parallel c.";
    const res = assertAllMathRendersWithKatex(mixed);
    expect(res.textJoined).toContain("Cho cấp số cộng");
    expect(res.textJoined).toContain("với");
    expect(res.textJoined).toContain("và đường thẳng");
    expect(res.mathSegs.some((m) => m.value.includes("u_n = u_1 + (n-1)d"))).toBe(true);
    expect(res.mathSegs.some((m) => m.value.includes("\\parallel"))).toBe(true);
  });

  test("Naked \\left. ... \\right|_{x=1} derivative answer stays intact as 1 KaTeX segment (no black merror bar)", () => {
    const raw = String.raw`\left.\dfrac{\mathrm{d}}{\mathrm{d}x}\left(x\sqrt{x^2+3}\right)\right|_{x=1} = 2{,}5 = \dfrac{5}{2}`;
    const res = assertAllMathRendersWithKatex(raw);
    expect(res.mathSegs.length).toBe(1);
    expect(res.mathSegs[0]!.value).toBe(raw);
    expect(res.textJoined).toBe("");
  });

  test("Text escapes outside $...$ (\\&, \\%, \\_, \\#, \\$, \\dots, \\ldots, ~) decode cleanly while preserving tabular and $...$ math", () => {
    const plainEscapes = "Tỉ lệ 50\\% học sinh chọn A \\& B\\dots";
    const segsPlain = parseMathTextSegments(plainEscapes, true);
    expect(segsPlain.every((s) => s.kind === "text")).toBe(true);
    expect(segsPlain.map((s) => s.value).join("")).toBe("Tỉ lệ 50% học sinh chọn A & B…");

    const allEscapes = "Mã \\#12, tệp bai\\_tap, giá 50\\$, 100\\%, A \\& B, tiếp\\ldots~hết";
    const segsAll = parseMathTextSegments(allEscapes, true);
    expect(segsAll.every((s) => s.kind === "text")).toBe(true);
    expect(segsAll.map((s) => s.value).join("")).toBe("Mã #12, tệp bai_tap, giá 50$, 100%, A & B, tiếp… hết");

    // Bảng tabular vẫn giữ nguyên cấu trúc bảng và dấu & chia cột
    const withTable = String.raw`\begin{tabular}{c|c} A & B \end{tabular}`;
    const segsTable = parseMathTextSegments(withTable, true);
    const tableSeg = segsTable.find((s) => s.kind === "table");
    expect(tableSeg).toBeDefined();
    expect(tableSeg?.table?.rows[0]?.cells.map((c) => c.content)).toEqual(["A", "B"]);

    // Công thức bên trong $...$ tuyệt đối không bị sửa ký tự thoát
    const withMath = "Cho $x_1 \\& x_2$ và 50\\% học sinh";
    const segsMath = parseMathTextSegments(withMath, true);
    const mathSeg = segsMath.find((s) => s.kind === "math");
    expect(mathSeg?.value).toBe(String.raw`x_1 \& x_2`);
    const textPart = segsMath.filter((s) => s.kind === "text").map((s) => s.value).join("");
    expect(textPart).toBe("Cho  và 50% học sinh");
  });

  test("stripCasioDisclaimerPrefix removes duplicated disclaimer headings (both & and \\&)", () => {
    expect(
      stripCasioDisclaimerPrefix("Cảnh báo giới hạn & miễn trừ sư phạm: Cần thử nhiều điểm mồi."),
    ).toBe("Cảnh báo giới hạn & miễn trừ sư phạm: Cần thử nhiều điểm mồi.".replace(/^Cảnh báo giới hạn & miễn trừ sư phạm:\s*/, ""));
    expect(
      stripCasioDisclaimerPrefix("Cảnh báo giới hạn \\& miễn trừ sư phạm: Chỉ áp dụng kiểm chứng nhanh."),
    ).toBe("Chỉ áp dụng kiểm chứng nhanh.");
    expect(stripCasioDisclaimerPrefix("Lưu ý riêng không có tiền tố.")).toBe("Lưu ý riêng không có tiền tố.");
  });

  test("Literal escaped newlines (\\n, \\n\\n, \\n-) normalize cleanly before KaTeX parsing and never leak red \\n", () => {
    const withSingle = "Bước 1: Tính đạo hàm $y' = 3x^2 - 3$\\nBước 2: Giải $y' = 0$";
    const r1 = assertAllMathRendersWithKatex(withSingle);
    expect(r1.textJoined).toContain("\n");
    expect(r1.textJoined).not.toContain("\\n");
    expect(r1.mathSegs.map((m) => m.value)).toEqual(["y' = 3x^2 - 3", "y' = 0"]);

    const withDouble = "$$x^2 - 4 = 0$$\\n\\nTa suy ra $x = \\pm 2$.";
    const r2 = assertAllMathRendersWithKatex(withDouble);
    expect(r2.textJoined).toContain("\n\n");
    expect(r2.textJoined).not.toContain("\\n");
    expect(r2.mathSegs.map((m) => m.value)).toEqual(["x^2 - 4 = 0", "x = \\pm 2"]);

    const withBullet = "Các nghiệm của phương trình:\\n- Trường hợp 1: $x = 1$\\n- Trường hợp 2: $x = -1$";
    const r3 = assertAllMathRendersWithKatex(withBullet);
    expect(r3.textJoined).toContain("\n- Trường hợp 1:");
    expect(r3.textJoined).toContain("\n- Trường hợp 2:");
    expect(r3.textJoined).not.toContain("\\n");

    // \\n dính sát bên trong biểu thức toán không làm nổ KaTeX thành chữ đỏ \n
    const insideMath = "$x = 1\\n y = 2$ và $a \\neq b, x \\notin A, \\nu = 2$";
    const r4 = assertAllMathRendersWithKatex(insideMath);
    expect(r4.mathSegs[0]!.value).not.toContain("\\n");
    expect(r4.mathSegs[1]!.value).toContain("\\neq");
    expect(r4.mathSegs[1]!.value).toContain("\\notin");
    expect(r4.mathSegs[1]!.value).toContain("\\nu");

    // Không phá cặp ngắt dòng \\ đứng trước biến n trong cases
    const casesStr = String.raw`$\begin{cases} x = 1 \\ n = 2 \end{cases}$`;
    expect(normalizeEscapedNewlines(casesStr)).toBe(casesStr);
    assertAllMathRendersWithKatex(casesStr);
  });

  test("TikZ \\node inside @@TIKZ@@ survives newline normalization intact", () => {
    const tikz = String.raw`@@TIKZ@@\begin{tikzpicture}\draw (0,0) rectangle (10.5,1.4);\node at (0.65,1.05) {$x$};\node at (0.65,0.35) {$y'$};\end{tikzpicture}@@/TIKZ@@`;
    expect(normalizeEscapedNewlines(tikz)).toBe(tikz);
    const segs = parseMathTextSegments(tikz, false);
    const tikzSegs = segs.filter((seg) => seg.kind === "tikz");
    expect(tikzSegs).toHaveLength(1);
    expect(tikzSegs[0]!.value).toContain(String.raw`\node at (0.65,1.05)`);
    expect(tikzSegs[0]!.value).not.toContain("\node");
    // Các lệnh \n... còn lại trong danh sách bảo vệ cũng giữ nguyên
    for (const cmd of ["newcommand", "newcount", "newdimen", "newlength", "newpage", "null", "num"]) {
      expect(normalizeEscapedNewlines(`\\${cmd} x`)).toBe(`\\${cmd} x`);
    }
  });

  test("stripChoiceLabelPrefix removes duplicated option labels like A. A. 2 and C. C. 3", () => {
    expect(stripChoiceLabelPrefix("A. 2", "multiple_choice")).toBe("2");
    expect(stripChoiceLabelPrefix("A. A. 2", "multiple_choice")).toBe("2");
    expect(stripChoiceLabelPrefix("C) C. 3", "multiple_choice")).toBe("3");
    expect(stripChoiceLabelPrefix("a) Mệnh đề đúng", "true_false")).toBe("Mệnh đề đúng");
    expect(stripChoiceLabelPrefix("$x = 5$", "multiple_choice")).toBe("$x = 5$");
  });
});
