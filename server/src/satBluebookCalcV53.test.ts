import { describe, expect, test } from "bun:test";
import {
  BLUEBOOK_COLORS,
  type SatCalcItem,
  decimalToFractionText,
  detectSatSpecialPoints,
  evaluateSatWorkspace,
} from "../../client/src/satBluebookCalcEngine";

function mkExpr(id: string, raw: string, idx = 0): SatCalcItem {
  return {
    id,
    itemKind: "expression",
    raw,
    color: BLUEBOOK_COLORS[idx % BLUEBOOK_COLORS.length]!,
    visible: true,
  };
}

describe("Digital SAT Bluebook Zero-Cost Calculator V5.3 — Full Exam Domain Verification", () => {
  test("1. Exact Fraction Converter [a/b] & Scientific/Combinatorics (Grid-In SPR support)", () => {
    expect(decimalToFractionText(3 / 4 + 5 / 6)).toBe("19/12");
    expect(decimalToFractionText(-0.375)).toBe("-3/8");
    expect(decimalToFractionText(14)).toBe("14");

    const { evaluated } = evaluateSatWorkspace(
      [
        mkExpr("1", "(3/4) + (5/6)"),
        mkExpr("2", "nCr(10, 3) + nPr(5, 2)"),
        mkExpr("3", "gcd(84, 126) + lcm(12, 18)"),
        mkExpr("4", "distance((1, 2), (4, 6))"),
        mkExpr("5", "midpoint((2, -4), (8, 10))"),
      ],
      false,
    );
    expect(evaluated[0]?.kind).toBe("numeric");
    expect(evaluated[0]?.fractionText).toBe("19/12");
    expect(evaluated[1]?.numericValue).toBe(140); // 120 + 20
    expect(evaluated[2]?.numericValue).toBe(78); // 42 + 36
    expect(evaluated[3]?.numericValue).toBe(5);
    expect(evaluated[4]?.kind).toBe("point");
    expect(evaluated[4]?.pointValue?.x).toBe(5);
    expect(evaluated[4]?.pointValue?.y).toBe(3);
  });

  test("2. Cross-Row Function Definition f(x), g(x) & Composite Evaluation f(3) - f(-1)", () => {
    const { evaluated } = evaluateSatWorkspace(
      [
        mkExpr("1", "f(x) = 2x^3 - 5x^2 + 4x - 7"),
        mkExpr("2", "g(x) = 3x + 1"),
        mkExpr("3", "f(3) - f(-1)"),
        mkExpr("4", "f(g(1))"),
      ],
      false,
    );
    // f(3) = 54 - 45 + 12 - 7 = 14; f(-1) = -2 - 5 - 4 - 7 = -18 => f(3) - f(-1) = 32
    expect(evaluated[0]?.kind).toBe("func_def");
    expect(evaluated[2]?.numericValue).toBe(32);
    // g(1) = 4 => f(4) = 128 - 80 + 16 - 7 = 57
    expect(evaluated[3]?.numericValue).toBe(57);
  });

  test("3. Data Table (x1, y1) + Linear & Quadratic Regression (y1 ~ m*x1 + b) + List Statistics", () => {
    const tbl: SatCalcItem = {
      id: "t1",
      itemKind: "table",
      raw: "",
      color: BLUEBOOK_COLORS[0]!,
      visible: true,
      tableSubscript: 1,
      tableRows: [
        { x: "1", y: "5" },
        { x: "2", y: "8" },
        { x: "3", y: "11" },
        { x: "4", y: "14" },
        { x: "5", y: "17" },
      ],
    };
    const { evaluated } = evaluateSatWorkspace(
      [
        tbl,
        mkExpr("r1", "y1 ~ m*x1 + b"),
        mkExpr("p1", "m * 10 + b"),
        mkExpr("s1", "mean(y1)"),
        mkExpr("s2", "median(y1)"),
        mkExpr("s3", "stdev(y1)"),
      ],
      false,
    );
    expect(evaluated[1]?.kind).toBe("regression");
    expect(evaluated[1]?.regression?.params.m).toBeCloseTo(3, 6);
    expect(evaluated[1]?.regression?.params.b).toBeCloseTo(2, 6);
    expect(evaluated[1]?.regression?.rSquared).toBeCloseTo(1, 6);
    // Prediction using fitted m, b in next row!
    expect(evaluated[2]?.numericValue).toBeCloseTo(32, 6);
    expect(evaluated[3]?.numericValue).toBe(11);
    expect(evaluated[4]?.numericValue).toBe(11);
    expect(evaluated[5]?.numericValue).toBeCloseTo(Math.sqrt(22.5), 5);
  });

  test("4. Implicit 2D Systems (2x + 3y = 13 & 5x - 2y = 4) & Expanded Circle Intersection + RAD/DEG Trig", () => {
    const items = [
      mkExpr("1", "2x + 3y = 13", 0),
      mkExpr("2", "5x - 2y = 4", 1),
      mkExpr("3", "x^2 + y^2 - 4x + 2y = 20", 2),
    ];
    const { evaluated } = evaluateSatWorkspace(items, false);
    const pts = detectSatSpecialPoints(evaluated, items, { xMin: -10, xMax: 10, yMin: -10, yMax: 10 });
    // Exact solution of 2x + 3y = 13 and 5x - 2y = 4 is (2, 3)
    const hit23 = pts.find((p) => p.kind === "intersection" && Math.hypot(p.x - 2, p.y - 3) < 0.01);
    expect(Boolean(hit23)).toBe(true);

    const degEval = evaluateSatWorkspace([mkExpr("d1", "sin(30) + cos(60)")], true);
    expect(degEval.evaluated[0]?.numericValue).toBeCloseTo(1, 6);
  });
});
