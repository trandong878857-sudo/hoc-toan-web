import { describe, expect, test } from "bun:test";
import { latexToPlainUnicode } from "./latexToPlainUnicode";

describe("latexToPlainUnicode", () => {
  test("đổi công thức LaTeX phổ biến sang Unicode sạch, không còn $ hay lệnh TeX thô", () => {
    const raw =
      "Cho hàm số $y = x^3 - 3x^2 + 1$ với $x_1 \\in \\mathbb{R}$, $\\Delta \\ge 0$, $\\frac{a}{b} \\le \\pi$, $\\sqrt{x} \\ne 0$ và $\\overrightarrow{AB}$.";
    const out = latexToPlainUnicode(raw);

    expect(out).not.toContain("$");
    expect(out).not.toContain("\\");
    expect(out).toContain("x³");
    expect(out).toContain("3x²");
    expect(out).toContain("x₁");
    expect(out).toContain("∈ ℝ");
    expect(out).toContain("Δ ≥ 0");
    expect(out).toContain("a/b ≤ π");
    expect(out).toContain("√(x) ≠ 0");
    expect(out).toContain("vectơ AB");
  });

  test("xử lý phân số phức hợp, căn bậc n, và không bao giờ phát sinh ký hiệu tổng chữ cái Hy Lạp", () => {
    const raw = "$$\\dfrac{x+1}{2} + \\sqrt[3]{x^2+1} + \\sum_{i=1}^{n} u_i$$";
    const out = latexToPlainUnicode(raw);
    expect(out).not.toContain("$");
    expect(out).not.toContain("\\");
    expect(out).toContain("(x+1)/2");
    expect(out).toContain("³√(x²+1)");
    expect(out).toContain("tổng");
    expect(out).not.toMatch(/[\u03A3\u2211]/);
  });

  test("cắt gọn theo độ dài tối đa cho thẻ OpenGraph Zalo / Messenger", () => {
    const longTex = "Tính giá trị lớn nhất của biểu thức $P = x^2 + y^2 + z^2$ khi $x, y, z \\in \\mathbb{R}$ thỏa mãn $x + y + z = 3$.";
    const clipped = latexToPlainUnicode(longTex, 50);
    expect(clipped.length).toBeLessThanOrEqual(50);
    expect(clipped.endsWith("…")).toBe(true);
    expect(clipped).not.toContain("$");
  });
});
