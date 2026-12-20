import { describe, expect, test } from "bun:test";
import { createMigratedTestDb } from "./testDb";
import { ensureCasioSkillsSchema, parseCasioKeys } from "./casioSkillsService";
import * as schema from "./schema";

describe("migration 0072 — casio_skills + trường bấm máy trên bank_questions", () => {
  test("DB dựng từ chuỗi migration có bảng casio_skills và đủ cột mới", async () => {
    const { sqlite, db } = createMigratedTestDb();
    const cols = (sqlite.query("PRAGMA table_info(bank_questions)").all() as { name: string }[]).map((c) => c.name);
    for (const col of ["has_casio_guide", "casio_skill_code", "storefront_featured", "certainty_level", "disclaimer_short", "disclaimer_tex", "external_code"]) {
      expect(cols).toContain(col);
    }
    const tables = (sqlite.query("SELECT name FROM sqlite_master WHERE type='table' AND name='casio_skills'").all() as { name: string }[]);
    expect(tables.length).toBe(1);

    // ensure chạy lại trên DB đã migrate phải êm (idempotent).
    ensureCasioSkillsSchema(db);
    ensureCasioSkillsSchema(db);

    const [skill] = await db.insert(schema.casioSkills).values({
      skillCode: "BM_KNTT_11_04",
      title: "Giới hạn hàm số bằng CALC",
      grade: 11,
      certaintyLevel: "heuristic_warning",
      disclaimerShort: "CALC chỉ dò xấp xỉ",
      disclaimerTex: "CALC tại $10^{-6}$ chỉ là dò xấp xỉ.",
      keys580Json: JSON.stringify(["menu", "1", "calc"]),
      keys880Json: JSON.stringify(["home", "1", "tools", "ok"]),
      videoUrl: "/casio-videos/BM_KNTT_11_04_gioi_han_ham_so_calc.mp4",
      storefrontFeatured: true,
      sortOrder: 9,
    }).returning({ id: schema.casioSkills.id });
    expect(skill?.id).toBeGreaterThan(0);

    const rows = await db.select().from(schema.casioSkills);
    expect(rows.length).toBe(1);
    expect(rows[0]?.certaintyLevel).toBe("heuristic_warning");
    expect(rows[0]?.storefrontFeatured).toBe(true);
    expect(parseCasioKeys(rows[0]?.keys880Json ?? "[]")).toEqual(["home", "1", "tools", "ok"]);
    expect(parseCasioKeys("không phải json")).toEqual([]);
  });
});
