import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema";
import { Actions } from "./actions";
import type { Ctx } from "./standalone/shim";
function makeDb(){const sqlite=new Database(":memory:");sqlite.exec("CREATE TABLE library_exams (id INTEGER PRIMARY KEY, title TEXT, exam_type TEXT, lesson_summary_override TEXT, school TEXT, province TEXT, school_year TEXT, status TEXT, visibility TEXT DEFAULT 'private', owner_approved INTEGER DEFAULT 0, owner_id INTEGER, share_code TEXT, forked_from_exam_id INTEGER, forked_from_kind TEXT, inferred_grade TEXT DEFAULT '', inferred_term TEXT DEFAULT '', inferred_difficulty REAL, covered_codes_json TEXT DEFAULT '[]', created_at INTEGER, updated_at INTEGER)");return drizzle(sqlite,{schema});}
function ctx(db:ReturnType<typeof makeDb>):Ctx{return {db:(()=>db) as unknown as Ctx["db"],viewer:{isOwner:true},invalidateQueries:()=>{}} as unknown as Ctx;}
describe("setExamLibraryPrivateBulk",()=>{
 test("admin chuyen hang loat, de nhap san bi bo qua",async()=>{
  const db=makeDb();const sqlite=(db as unknown as {$client:Database}).$client;
  sqlite.exec("INSERT INTO library_exams (id,title,exam_type,school,province,school_year,status,owner_id,created_at,updated_at) VALUES (1,\"TEST 1\",\"GK1\",\"\",\"\",\"2026-2027\",\"published\",0,0,0),(2,\"TEST 2\",\"GK1\",\"\",\"\",\"2026-2027\",\"published\",5,0,0),(3,\"TEST 3\",\"GK1\",\"\",\"\",\"2026-2027\",\"draft\",0,0,0)");
  const r=await Actions.setExamLibraryPrivateBulk.handler(ctx(db),{ids:[1,2,3,999]});
  expect(r).toEqual({ok:true,changed:2,skipped:2});
  const rows=sqlite.query("SELECT status FROM library_exams ORDER BY id").all() as {status:string}[];
  expect(rows.map(x=>x.status)).toEqual(["draft","draft","draft"]);
 });
});
