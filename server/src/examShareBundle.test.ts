import { describe, expect, test } from "bun:test";
import { parseBundleExamRefs, randomBundleShareCode } from "./examShareBundleService";

describe("examShareBundleService", () => {
  test("randomBundleShareCode produces GOI-XXXXXX format with unambiguous chars", () => {
    for (let i = 0; i < 20; i++) {
      const code = randomBundleShareCode();
      expect(code).toMatch(/^GOI-[A-HJ-NP-Z2-9]{6}$/);
    }
  });

  test("parseBundleExamRefs parses mixed library/generated refs, legacy numbers, and deduplicates", () => {
    const raw = JSON.stringify([
      { kind: "generated", id: 12 },
      { kind: "library", id: 5 },
      { kind: "generated", id: 12 },
      5,
      { kind: "library", id: -1 },
      "bad",
    ]);
    expect(parseBundleExamRefs(raw)).toEqual([
      { kind: "generated", id: 12 },
      { kind: "library", id: 5 },
    ]);
    expect(parseBundleExamRefs("not-json")).toEqual([]);
  });
});
