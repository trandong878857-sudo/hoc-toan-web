// Theme sáng/tối theo tài khoản (Alpha 13/12/2026): mặc định sáng,
// HS/GV/admin lưu riêng, không lẫn nhau; khách không lưu được.
// Chạy: bun test server/src/themePreference.test.ts
import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as schema from "./schema";
import { Actions } from "./actions";
import type { Ctx } from "./standalone/shim";

function makeDb() {
  const sqlite = new Database(":memory:");
  const dir = join(import.meta.dir, "..", "..", "drizzle");
  for (const name of readdirSync(dir).filter((item) => item.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(join(dir, name), "utf8"));
  }
  return drizzle(sqlite, { schema });
}
type TestDb = ReturnType<typeof makeDb>;
function fakeCtx(db: TestDb, owner = false): Ctx {
  return { db: (() => db) as unknown as Ctx["db"], viewer: owner ? { isOwner: true } : undefined, invalidateQueries: () => {} } as unknown as Ctx;
}
async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

describe("theme theo tài khoản", () => {
  test("mặc định sáng; HS/GV/admin lưu riêng; khách bị chặn", async () => {
    const db = makeDb();
    const teacherToken = "teacher-theme-token-123456";
    const studentToken = "student-theme-token-123456";
    await db.insert(schema.teachers).values({ id: 7, name: "GV TEST", email: "gv-theme@example.com", status: "approved" });
    await db.insert(schema.teacherSessions).values({ teacherId: 7, tokenHash: await sha256Hex(teacherToken), expiresAt: new Date(Date.now() + 86400000) });
    await db.insert(schema.students).values({ id: 9, name: "HS TEST", accessCodeHash: await sha256Hex("HSCODE9") });
    await db.insert(schema.studentSessions).values({ studentId: 9, tokenHash: await sha256Hex(studentToken), expiresAt: new Date(Date.now() + 86400000) });

    expect((await Actions.getMyTheme.handler(fakeCtx(db, true), { accountKind: "owner" })).theme).toBe("light");
    expect((await Actions.getMyTheme.handler(fakeCtx(db), { accountKind: "teacher", teacherToken })).theme).toBe("light");
    expect((await Actions.getMyTheme.handler(fakeCtx(db), { accountKind: "student", sessionToken: studentToken })).theme).toBe("light");

    await Actions.updateMyTheme.handler(fakeCtx(db), { accountKind: "student", sessionToken: studentToken, theme: "dark" });
    expect((await Actions.getMyTheme.handler(fakeCtx(db), { accountKind: "student", sessionToken: studentToken })).theme).toBe("dark");
    expect((await Actions.getMyTheme.handler(fakeCtx(db), { accountKind: "teacher", teacherToken })).theme).toBe("light");
    expect((await Actions.getMyTheme.handler(fakeCtx(db, true), { accountKind: "owner" })).theme).toBe("light");

    await Actions.updateMyTheme.handler(fakeCtx(db, true), { accountKind: "owner", theme: "dark" });
    expect((await Actions.getMyTheme.handler(fakeCtx(db, true), { accountKind: "owner" })).theme).toBe("dark");
    expect((await Actions.getMyTheme.handler(fakeCtx(db), { accountKind: "teacher", teacherToken })).theme).toBe("light");

    await expect(Actions.updateMyTheme.handler(fakeCtx(db), { accountKind: "owner", theme: "dark" })).rejects.toThrow();
    await expect(Actions.updateMyTheme.handler(fakeCtx(db), { accountKind: "teacher", theme: "dark" })).rejects.toThrow();
    await expect(Actions.updateMyTheme.handler(fakeCtx(db), { accountKind: "student", theme: "dark" })).rejects.toThrow();
  });
});
