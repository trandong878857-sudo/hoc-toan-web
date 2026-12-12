import { Database } from "bun:sqlite";
const db = new Database(process.env.APP_DB || "/app/app.db", { readonly: true });
const count = (sql) => db.query(sql).get().n;
const out = {
  library_exams: count("SELECT COUNT(*) n FROM library_exams"),
  library_questions: count("SELECT COUNT(*) n FROM library_exam_questions"),
  exam_821_questions: count("SELECT COUNT(*) n FROM library_exam_questions WHERE exam_id = (SELECT id FROM library_exams WHERE title LIKE '%821%' LIMIT 1)"),
  links: count("SELECT COUNT(*) n FROM exam_share_links"),
  attempts: count("SELECT COUNT(*) n FROM exam_attempts"),
  students: count("SELECT COUNT(*) n FROM students"),
};
console.log(JSON.stringify(out));
