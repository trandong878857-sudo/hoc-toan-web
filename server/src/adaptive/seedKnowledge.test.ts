// Test seed cây kiến thức Toán 10–12: idempotent, mã bài khớp app,
// suy mã từ grade/lesson ngân hàng và từ bài học trong khóa.
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as schema from "../schema";
import {
  knowledgeCodeFromBankLesson,
  knowledgeCodeFromCourseLesson,
  knowledgeSeedEdges,
  knowledgeSeedNodes,
  seedKnowledge,
} from "./seedKnowledge";

function makeDb() {
  const sqlite = new Database(":memory:");
  const dir = join(import.meta.dir, "..", "..", "..", "drizzle");
  for (const name of readdirSync(dir).filter((item) => item.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(join(dir, name), "utf8"));
  }
  return drizzle(sqlite, { schema });
}

describe("seedKnowledge", () => {
  test("đủ 3 khối, chương và 79 bài; mã duy nhất; cạnh trỏ tới mã có thật", () => {
    const nodes = knowledgeSeedNodes();
    const codes = new Set(nodes.map((node) => node.code));
    expect(codes.size).toBe(nodes.length);
    // 3 khối + (9+9+6) chương + (27+33+19) bài = 106 nút.
    expect(nodes.length).toBe(106);
    expect(codes.has("12.9")).toBe(true);
    expect(codes.has("10.27")).toBe(true);
    expect(codes.has("11.33")).toBe(true);
    for (const node of nodes) {
      if (node.parentCode) expect(codes.has(node.parentCode)).toBe(true);
    }
    for (const edge of knowledgeSeedEdges()) {
      expect(codes.has(edge.nodeCode)).toBe(true);
      expect(codes.has(edge.prerequisiteCode)).toBe(true);
      expect(edge.nodeCode).not.toBe(edge.prerequisiteCode);
    }
  });

  test("chạy 2 lần không nhân đôi; giữ tóm tắt công thức đã sửa tay", async () => {
    const db = makeDb();
    const first = await seedKnowledge(db);
    expect(first.nodesInserted).toBe(first.nodesTotal);
    expect(first.edgesInserted).toBe(first.edgesTotal);
    const second = await seedKnowledge(db);
    expect(second.nodesInserted).toBe(0);
    expect(second.edgesInserted).toBe(0);
    const rows = await db.select().from(schema.knowledgeNodes);
    expect(rows.length).toBe(first.nodesTotal);
    const lesson129 = rows.find((row) => row.code === "12.9");
    expect(lesson129?.title).toContain("Khoảng biến thiên");
    expect(lesson129?.parentId).not.toBeNull();
    expect(lesson129?.formulaSummaryTex.length).toBeGreaterThan(0);
  });

  test("suy mã kiến thức từ ngân hàng và bài học khóa", () => {
    expect(knowledgeCodeFromBankLesson("Lớp 12", "Bài 9: Khoảng biến thiên")).toBe("12.9");
    expect(knowledgeCodeFromBankLesson("Lớp 10", "Bài 27: Thực hành")).toBe("10.27");
    expect(knowledgeCodeFromBankLesson("ĐGNL", "Toán học")).toBeNull();
    expect(knowledgeCodeFromBankLesson("Lớp 12", "Chưa phân loại")).toBeNull();
    expect(knowledgeCodeFromCourseLesson("C3 · B9 Phần 1", "Mã bài 12.9 · video", "Lớp 12")).toBe("12.9");
    expect(knowledgeCodeFromCourseLesson("C3 · B9 Phần 1", "", "12")).toBe("12.9");
    expect(knowledgeCodeFromCourseLesson("Bài mở đầu", "", "Lớp 12")).toBeNull();
  });
});
