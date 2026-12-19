import { describe, expect, test } from "bun:test";
import katex from "katex";
import { parseMathTextSegments } from "./MathText";
import { normalizeFormulaSummaryTex } from "./AdaptiveWrongHelp";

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
    const mixed = String.raw`Cho cấp số cộng u_n = u_1 + (n-1)d với d \ge 2 và đường thẳng d \parallel c.`;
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
});
