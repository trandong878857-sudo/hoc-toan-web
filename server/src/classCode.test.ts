// Mã lớp cho khóa học (sửa 10/12): chủ app tạo khóa cũng phải có mã lớp
// như giáo viên ngoài; khóa cũ chưa có mã thì lấy qua ensureClassCode;
// migration 0050 cấp mã cho các khóa cũ đang NULL.
// Chạy: bun test server/src/classCode.test.ts
// DB trong bộ nhớ, chỉ có bảng courses tối thiểu (saveCourse của chủ app
// chỉ chạm courses + teacherWorkLog — ghi log lỗi được nuốt êm nên bảng
// log không cần có mặt).
import { describe, expect, test, beforeAll } from "bun:test";
import { readFileSync } from "node:fs";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import { Actions } from "./actions";
import type { Ctx } from "./standalone/shim";

const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
const MIGRATION = new URL("../../drizzle/0050_backfill_class_codes.sql", import.meta.url);

let sqlite: Database;
let db: ReturnType<typeof drizzle<typeof schema>>;

function fakeCtx(viewer: Ctx["viewer"]): Ctx {
  return {
    slug: "class-code-test",
    invocationId: "test",
    spaceDir: "/tmp",
    db: (() => db) as unknown as Ctx["db"],
    viewer,
    blobs: {} as unknown as Ctx["blobs"],
    agent: {} as unknown as Ctx["agent"],
    inference: {} as unknown as Ctx["inference"],
    tool: {} as unknown as Ctx["tool"],
    emit: () => {},
    invalidateQueries: () => {},
    executePrivileged: (async () => { throw new Error("privileged not used in this test"); }) as unknown as Ctx["executePrivileged"],
  } as unknown as Ctx;
}

const ownerCtx = () => fakeCtx({ kind: "local", isOwner: true });

beforeAll(() => {
  sqlite = new Database(":memory:");
  sqlite.exec(`
    CREATE TABLE courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      grade TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price_vnd INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'draft',
      owner_id INTEGER NOT NULL DEFAULT 0,
      class_code TEXT,
      auto_approve INTEGER NOT NULL DEFAULT 0,
      product_kind TEXT NOT NULL DEFAULT 'class_course',
      package_tier TEXT NOT NULL DEFAULT 'class_full',
      features_json TEXT NOT NULL DEFAULT '{}',
      school_year TEXT NOT NULL DEFAULT '2026-2027',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
  db = drizzle(sqlite, { schema });
});

async function classCodeOf(id: number): Promise<string | null> {
  const [row] = await db.select({ classCode: schema.courses.classCode }).from(schema.courses).where(eq(schema.courses.id, id)).limit(1);
  return row?.classCode ?? null;
}

describe("saveCourse sinh mã lớp cho chủ app", () => {
  test("chủ app tạo khóa mới: có mã 6 ký tự, đúng bảng chữ cái", async () => {
    const first = await Actions.saveCourse.handler(ownerCtx(), { title: "Khóa thử 1", grade: "Lớp 12", description: "", priceVnd: 0, status: "draft" });
    const code1 = await classCodeOf(first.id);
    expect(code1).toMatch(CODE_RE);
    const second = await Actions.saveCourse.handler(ownerCtx(), { title: "Khóa thử 2", grade: "Lớp 10", description: "", priceVnd: 0, status: "draft" });
    const code2 = await classCodeOf(second.id);
    expect(code2).toMatch(CODE_RE);
    expect(code2).not.toBe(code1);
  });

  test("mã không trùng mã đã có trong bảng", async () => {
    const [seeded] = await db.insert(schema.courses).values({ title: "Khóa gieo mã", grade: "Lớp 11", description: "", priceVnd: 0, status: "draft", ownerId: 9, classCode: "K7M2QX" }).returning({ id: schema.courses.id });
    const made: string[] = [];
    for (let i = 0; i < 5; i++) {
      const created = await Actions.saveCourse.handler(ownerCtx(), { title: `Khóa thử trùng ${i}`, grade: "Lớp 12", description: "", priceVnd: 0, status: "draft" });
      made.push((await classCodeOf(created.id)) ?? "");
    }
    expect(new Set(made).size).toBe(5);
    expect(made).not.toContain("K7M2QX");
    expect(seeded).toBeDefined();
  });
});

describe("ensureClassCode cho khóa cũ chưa có mã", () => {
  test("khóa NULL lấy được mã mới; gọi lại giữ nguyên mã đó", async () => {
    const [row] = await db.insert(schema.courses).values({ title: "Khóa cũ không mã", grade: "Lớp 12", description: "", priceVnd: 0, status: "draft", ownerId: 0, classCode: null }).returning({ id: schema.courses.id });
    if (!row) throw new Error("Không tạo được khóa thử.");
    const first = await Actions.ensureClassCode.handler(ownerCtx(), { courseId: row.id });
    expect(first.classCode).toMatch(CODE_RE);
    expect(await classCodeOf(row.id)).toBe(first.classCode);
    const again = await Actions.ensureClassCode.handler(ownerCtx(), { courseId: row.id });
    expect(again.classCode).toBe(first.classCode);
  });

  test("khóa đã có mã thì giữ nguyên mã cũ, không sinh mã mới", async () => {
    const [row] = await db.insert(schema.courses).values({ title: "Khóa đã có mã", grade: "Lớp 10", description: "", priceVnd: 0, status: "draft", ownerId: 0, classCode: "FPENSD" }).returning({ id: schema.courses.id });
    if (!row) throw new Error("Không tạo được khóa thử.");
    const result = await Actions.ensureClassCode.handler(ownerCtx(), { courseId: row.id });
    expect(result.classCode).toBe("FPENSD");
    expect(await classCodeOf(row.id)).toBe("FPENSD");
  });

  test("khóa không tồn tại thì báo lỗi phạm vi", async () => {
    await expect(Actions.ensureClassCode.handler(ownerCtx(), { courseId: 999999 })).rejects.toThrow("Không tìm thấy dữ liệu trong phạm vi hiện tại.");
  });
});

describe("migration 0050 cấp mã cho khóa NULL", () => {
  test("chạy đúng file SQL: khóa NULL có mã hợp lệ + duy nhất, mã cũ giữ nguyên", () => {
    const scratch = new Database(":memory:");
    scratch.exec(`
      CREATE TABLE courses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        grade TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        price_vnd INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'draft',
        owner_id INTEGER NOT NULL DEFAULT 0,
        class_code TEXT,
        auto_approve INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      -- Trạng thái thật của DB live: index UNIQUE từ migration 0035 đã có
      -- sẵn (cho nhiều NULL, chặn mã trùng) — migration 0050 chỉ UPDATE.
      CREATE UNIQUE INDEX courses_class_code_unique ON courses (class_code);
      INSERT INTO courses (title, grade, class_code, created_at, updated_at) VALUES
        ('toán 10', 'Lớp 10', 'FPENSD', 0, 0),
        ('Toán 10', 'Lớp 10', NULL, 0, 0),
        ('Lớp KT 0512 — 10A1', 'Lớp 10', 'HWA427', 0, 0),
        ('TOÁN 12 THPT', 'Lớp 12', NULL, 0, 0);
    `);
    // Chạy đúng cách apply-migration.mjs tách statement: bỏ dòng "--",
    // tách theo dấu ";" rồi chạy từng câu.
    const sql = readFileSync(MIGRATION, "utf-8");
    const statements = sql
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n")
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const statement of statements) scratch.exec(statement);
    const rows = scratch.query("SELECT id, class_code AS code FROM courses ORDER BY id").all() as { id: number; code: string | null }[];
    expect(rows.map((r) => r.code)).toHaveLength(4);
    for (const row of rows) expect(row.code).toMatch(CODE_RE);
    expect(new Set(rows.map((r) => r.code)).size).toBe(4);
    expect(rows.find((r) => r.id === 1)?.code).toBe("FPENSD");
    expect(rows.find((r) => r.id === 3)?.code).toBe("HWA427");
    // Index UNIQUE chặn mã trùng về sau (chèn trùng phải văng lỗi).
    expect(() => scratch.exec("INSERT INTO courses (title, grade, class_code, created_at, updated_at) VALUES ('Trùng mã', 'Lớp 12', 'FPENSD', 0, 0)")).toThrow();
  });
});
