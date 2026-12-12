#!/usr/bin/env node
// CLI `ht` — chạy các thao tác của app Học Toán Online bằng lệnh code.
// Cơ chế: mọi nút bấm trên giao diện web đều gọi POST /actions {action, args}
// nên CLI chỉ là lớp vỏ mỏng gửi đúng các lệnh đó. Chạy được bằng node (>=18)
// hoặc bun. KHÔNG sửa dữ liệu qua DB trực tiếp — mọi thay đổi đi qua action.
//
//   ht dang-nhap            — đăng nhập owner 1 lần, lưu cookie phiên (chmod 600)
//   ht tron-de --ma-tran 5 --so-ma 3
//   ht liet-ke-de           — liệt kê ma trận + đề đã tạo
//   ht xem-de 821           — xem đề theo id hoặc mã đề (thêm --dap-an để xem đáp án)
//   ht doi-cau --de 821 --cau 1 [--ngau-nhien | --chon <id-cau-ngan-hang>]
//   ht tao-link-thi --de 821
//   ht ket-qua-link <token-hoac-id-link>
//   ht goi <ten-action> [--json '{...}']
import { chmodSync, existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const VERSION = "1.0.0";
const DEFAULT_BASE = "http://localhost:3000";
const PUBLIC_URL = "https://hocgihocdi.online";
const SESSION_FILE = join(homedir(), ".ht-cli-session");
const COOKIE_NAME = "ht-owner-session";

// ---------------------------------------------------------------------------
// Tiện ích nhỏ
// ---------------------------------------------------------------------------
function fail(message, hint) {
  console.error(`Lỗi: ${message}`);
  if (hint) console.error(hint);
  process.exit(1);
}

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq >= 0) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

function flagBool(flags, name) {
  return flags[name] === true || flags[name] === "true" || flags[name] === "1";
}

function flagInt(flags, name, fallback) {
  if (flags[name] === undefined) return fallback;
  const n = Number.parseInt(String(flags[name]), 10);
  if (!Number.isFinite(n)) fail(`--${name} phải là số nguyên, nhận được: ${flags[name]}`);
  return n;
}

// ---------------------------------------------------------------------------
// Phiên đăng nhập owner (cookie ht-owner-session, lưu chmod 600)
// ---------------------------------------------------------------------------
function loadSession() {
  try {
    if (!existsSync(SESSION_FILE)) return null;
    const data = JSON.parse(readFileSync(SESSION_FILE, "utf-8"));
    if (!data?.token) return null;
    if (data.expiresAt && new Date(data.expiresAt).getTime() <= Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

function saveSession(token, expiresAt) {
  const tmp = `${SESSION_FILE}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify({ token, expiresAt, savedAt: new Date().toISOString() }, null, 2), { mode: 0o600 });
  chmodSync(tmp, 0o600);
  // Ghi đè nguyên tử: đổi tên thay vì ghi trực tiếp lên file cũ.
  renameSync(tmp, SESSION_FILE);
  chmodSync(SESSION_FILE, 0o600);
}

function clearSession() {
  try {
    if (existsSync(SESSION_FILE)) unlinkSync(SESSION_FILE);
  } catch { /* bỏ qua */ }
}

function cookieHeader() {
  const session = loadSession();
  return session ? `${COOKIE_NAME}=${session.token}` : null;
}

// Hỏi mật khẩu không hiện chữ ra màn hình. Chỉ chạy được trong terminal;
// nếu stdin không phải terminal thì đọc HT_OWNER_PASSWORD (phương án dự phòng).
async function promptPassword(label) {
  if (!process.stdin.isTTY) {
    const fromEnv = process.env.HT_OWNER_PASSWORD;
    if (fromEnv) return fromEnv;
    fail("Không đọc được mật khẩu: hãy chạy trong terminal (hoặc đặt biến HT_OWNER_PASSWORD).");
  }
  process.stdout.write(label);
  const stdin = process.stdin;
  stdin.setRawMode(true);
  stdin.resume();
  let password = "";
  return await new Promise((resolve) => {
    const cleanup = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("data", onData);
    };
    const onData = (chunk) => {
      for (const ch of chunk.toString("utf8")) {
        if (ch === "\n" || ch === "\r") {
          cleanup();
          process.stdout.write("\n");
          resolve(password);
          return;
        }
        if (ch === "\u0003") { // Ctrl+C
          cleanup();
          process.stdout.write("\n");
          process.exit(130);
        }
        if (ch === "\u007f") { // Backspace
          password = password.slice(0, -1);
          continue;
        }
        password += ch;
      }
    };
    stdin.on("data", onData);
  });
}

// ---------------------------------------------------------------------------
// Gọi server
// ---------------------------------------------------------------------------
function baseUrl(flags) {
  return (flags.base || process.env.HT_BASE || DEFAULT_BASE).replace(/\/+$/, "");
}

async function postJson(base, path, body, { withCookie = true } = {}) {
  const headers = { "content-type": "application/json" };
  if (withCookie) {
    const cookie = cookieHeader();
    if (cookie) headers.cookie = cookie;
  }
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let parsed = {};
  try { parsed = JSON.parse(text); } catch { /* giữ nguyên text */ }
  return { status: res.status, headers: res.headers, body: parsed, text };
}

async function callAction(base, name, args) {
  const payload = { action: name, args };
  const { status, body } = await postJson(base, "/actions", payload);
  if (status !== 200 || body.error) {
    const message = body.error || `HTTP ${status}`;
    if (/đăng nhập/i.test(message)) {
      fail(message, "Chạy: ht dang-nhap   (đăng nhập owner 1 lần, các lệnh thật mới chạy được)");
    }
    fail(message);
  }
  return body.data;
}

// Liệt kê ngân hàng (ma trận + đề đã tạo). Dùng cho liet-ke-de và để tra
// id đề từ mã đề (versionCode).
async function loadBank(base) {
  return await callAction(base, "listQuestionBank", { search: "", limit: 0, offset: 0 });
}

async function resolveExamId(base, ref) {
  const bank = await loadBank(base);
  const hit = (bank.exams || []).find(
    (exam) => String(exam.id) === String(ref) || String(exam.versionCode) === String(ref),
  );
  if (!hit) {
    const codes = (bank.exams || []).map((exam) => exam.versionCode).join(", ") || "(chưa có đề nào)";
    fail(`Không tìm thấy đề "${ref}".`, `Các mã đề hiện có: ${codes}`);
  }
  return hit;
}

// ---------------------------------------------------------------------------
// In kết quả ra terminal
// ---------------------------------------------------------------------------
function printExam(exam, questions) {
  console.log(`Đề #${exam.id} — mã ${exam.versionCode} — ${exam.title}`);
  console.log(`Khối: ${exam.grade} · ${exam.durationMinutes} phút · ${questions.length} câu · ${exam.published ? "Đã mở" : "Chưa mở"}`);
  const typeName = { multiple_choice: "TN", true_false: "Đ/S", short_answer: "TLN", essay: "Tự luận" };
  for (const q of questions) {
    console.log(`\nCâu ${q.position} [${typeName[q.questionType] || q.questionType} · Mức ${q.level} · ${q.lesson}]`);
    console.log(`  ${q.promptTex}`);
    if (Array.isArray(q.options) && q.options.length) {
      q.options.forEach((opt, i) => console.log(`  ${"ABCD"[i] || i + 1}. ${opt}`));
    }
  }
}

// ---------------------------------------------------------------------------
// Các lệnh
// ---------------------------------------------------------------------------
async function cmdDangNhap(base) {
  const password = await promptPassword("Mật khẩu owner: ");
  if (!password) fail("Chưa nhập mật khẩu.");
  const { status, headers, body } = await postJson(base, "/owner/login", { password }, { withCookie: false });
  if (status !== 200 || body.error) {
    const serverMessage = body.error || `Đăng nhập thất bại (HTTP ${status}).`;
    const hint = /chưa đặt mật khẩu/i.test(serverMessage)
      ? "Tài khoản owner chưa có mật khẩu — đặt lần đầu trên web hoặc bằng `bun run owner:reset` qua SSH."
      : "Kiểm tra lại mật khẩu owner rồi thử lại.";
    fail(serverMessage, hint);
  }
  const setCookies = typeof headers.getSetCookie === "function"
    ? headers.getSetCookie()
    : [headers.get("set-cookie")].filter(Boolean);
  let token = null;
  let expiresAt = null;
  for (const cookie of setCookies) {
    const m = /(?:^|;\s*)ht-owner-session=([^;]+)/.exec(cookie);
    if (m) {
      token = decodeURIComponent(m[1]);
      const exp = /Expires=([^;]+)/i.exec(cookie);
      if (exp) expiresAt = new Date(exp[1]).toISOString();
    }
  }
  if (!token) fail("Đăng nhập xong nhưng server không trả cookie phiên — thử lại.");
  saveSession(token, expiresAt);
  console.log("Đã đăng nhập owner. Phiên lưu ở ~/.ht-cli-session (30 ngày).");
  console.log("Từ giờ các lệnh sẽ dùng phiên này, không cần nhập lại mật khẩu.");
}

async function cmdDangXuat(base) {
  const cookie = cookieHeader();
  if (cookie) await postJson(base, "/owner/logout", {});
  clearSession();
  console.log("Đã đăng xuất owner, xóa phiên lưu trên máy này.");
}

async function cmdGoi(base, flags, positional) {
  const name = positional[0];
  if (!name) fail("Thiếu tên action.", "Ví dụ: ht goi listQuestionBank --json '{\"search\":\"\",\"limit\":0,\"offset\":0}'");
  let args = {};
  if (flags.json) {
    let raw = String(flags.json);
    if (raw === "-") raw = await readStdinAll();
    try {
      args = JSON.parse(raw);
    } catch {
      fail("--json phải là JSON hợp lệ.");
    }
  }
  const data = await callAction(base, name, args);
  console.log(JSON.stringify(data, null, 2));
}

// Đọc toàn bộ stdin (dùng khi --json "-" để tránh giới hạn độ dài dòng lệnh).
function readStdinAll() {
  return new Promise((resolvePromise, reject) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { data += chunk; });
    process.stdin.on("end", () => resolvePromise(data));
    process.stdin.on("error", reject);
  });
}

async function cmdTronDe(base, flags) {
  const matrixId = flagInt(flags, "ma-tran", NaN);
  if (!Number.isFinite(matrixId)) fail("Thiếu --ma-tran <id>.", "Ví dụ: ht tron-de --ma-tran 5 --so-ma 3");
  const args = {
    matrixId,
    publish: flagBool(flags, "xuat-ban"),
    versionCount: flagInt(flags, "so-ma", 1),
  };
  const firstCode = flagInt(flags, "ma-dau", NaN);
  if (Number.isFinite(firstCode)) args.firstCode = firstCode;
  const data = await callAction(base, "generateExam", args);
  if (!data.ok) {
    console.log("Chưa sinh được đề.");
    if (data.blockedReason) console.log(`Lý do: ${data.blockedReason}`);
    for (const s of data.shortages || []) {
      console.log(`  Thiếu: ${s.lesson} · ${s.questionType} · Mức ${s.level} — cần ${s.required}, có ${s.available} (thiếu ${s.missing})`);
    }
    if ((data.excluded || []).length) {
      console.log(`  Có ${data.excluded.length} câu bị loại do chưa đạt chuẩn nhất quán.`);
    }
    process.exit(1);
  }
  console.log(`Đã sinh ${data.codes.length} mã đề: ${data.codes.join(", ")}`);
  console.log(`ID đề: ${data.ids.join(", ")}`);
}

async function cmdLietKeDe(base) {
  const bank = await loadBank(base);
  console.log(`Ma trận (${(bank.matrices || []).length}):`);
  for (const m of bank.matrices || []) {
    const rows = (m.rows || []).map((r) => `${r.lesson} (${r.questionType} M${r.level} x${r.quantity})`).join("; ");
    console.log(`  #${m.id} — ${m.title} · ${m.grade} · ${m.durationMinutes} phút · trộn câu: ${m.shuffleQuestions ? "có" : "không"} · trộn đáp án: ${m.shuffleOptions ? "có" : "không"}`);
    if (rows) console.log(`      ${rows}`);
  }
  console.log(`\nĐề đã tạo (${(bank.exams || []).length}):`);
  for (const e of bank.exams || []) {
    console.log(`  #${e.id} — mã ${e.versionCode} — ${e.title} · ${e.grade} · ${e.durationMinutes} phút · ${e.questionCount} câu · ${e.published ? "Đã mở" : "Chưa mở"}`);
  }
}

async function cmdXemDe(base, flags, positional) {
  const ref = positional[0];
  if (!ref) fail("Thiếu mã đề hoặc id đề.", "Ví dụ: ht xem-de 821");
  const exam = await resolveExamId(base, ref);
  const detail = await callAction(base, "getGeneratedExam", { id: exam.id });
  printExam(detail.exam, detail.questions);
  if (detail.excludedCount) console.log(`\n(Có ${detail.excludedCount} câu bị loại khỏi đáp án do chưa đạt chuẩn.)`);
  if (flagBool(flags, "dap-an")) {
    const key = await callAction(base, "getExamAnswerKey", { id: exam.id });
    console.log(`\nĐáp án (mã ${key.versionCode}):`);
    for (const a of key.answers || []) {
      console.log(`  Câu ${a.position}: ${a.answer}`);
    }
    if ((key.excluded || []).length) console.log(`  (Có ${key.excluded.length} câu chưa có đáp án do bị loại.)`);
  }
}

async function cmdDoiCau(base, flags) {
  const ref = flags.de;
  const position = flagInt(flags, "cau", NaN);
  if (!ref) fail("Thiếu --de <id-hoặc-mã-đề>.");
  if (!Number.isFinite(position)) fail("Thiếu --cau <vị-trí-câu-trong-đề> (số thứ tự câu, bắt đầu từ 1).");
  const exam = await resolveExamId(base, ref);
  const detail = await callAction(base, "getGeneratedExam", { id: exam.id });
  const row = (detail.questions || []).find((q) => q.position === position);
  if (!row) fail(`Đề mã ${exam.versionCode} không có câu ở vị trí ${position}.`, `Đề có ${detail.questions.length} câu.`);
  const search = typeof flags.tim === "string" ? flags.tim : undefined;

  if (flagBool(flags, "ngau-nhien")) {
    const data = await callAction(base, "swapRandomExamQuestion", { examId: exam.id, generatedQuestionId: row.id, search });
    console.log(`Đã đổi ngẫu nhiên câu ${position} (mã ${exam.versionCode}) sang câu ngân hàng #${data.newBankQuestionId}. Vị trí, phần thi và điểm giữ nguyên.`);
    return;
  }
  if (flags.chon !== undefined) {
    const newId = flagInt(flags, "chon", NaN);
    if (!Number.isFinite(newId)) fail("--chon phải là id câu trong ngân hàng (số nguyên).");
    const data = await callAction(base, "swapExamQuestion", { examId: exam.id, generatedQuestionId: row.id, newBankQuestionId: newId });
    console.log(`Đã đổi câu ${position} (mã ${exam.versionCode}) sang câu ngân hàng #${data.newBankQuestionId}. Vị trí, phần thi và điểm giữ nguyên.`);
    return;
  }
  const page = await callAction(base, "listSwapCandidates", { examId: exam.id, generatedQuestionId: row.id, search, limit: 5, offset: 0 });
  console.log(`Câu hiện tại ${position} (mã ${exam.versionCode}): ${page.current.lesson} · ${page.current.questionType} · Mức ${page.current.level}`);
  console.log(`Có ${page.totalCandidates} câu phù hợp để đổi (đang hiện ${page.candidates.length}):`);
  for (const c of page.candidates) {
    console.log(`\n  #${c.id} — ${c.lesson} · ${c.questionType} · Mức ${c.level}`);
    console.log(`  ${c.promptTex}`);
    if (Array.isArray(c.options) && c.options.length) {
      c.options.forEach((opt, i) => console.log(`  ${"ABCD"[i] || i + 1}. ${opt}`));
    }
    console.log(`  Đáp án: ${c.answerTex}`);
  }
  console.log(`\nĐể đổi sang một câu trên: ht doi-cau --de ${ref} --cau ${position} --chon <id-cau>`);
  console.log(`Để bốc ngẫu nhiên: ht doi-cau --de ${ref} --cau ${position} --ngau-nhien`);
}

async function cmdTaoLinkThi(base, flags) {
  const ref = flags.de;
  if (!ref) fail("Thiếu --de <id-hoặc-mã-đề>.", "Ví dụ: ht tao-link-thi --de 821");
  const exam = await resolveExamId(base, ref);
  const config = {
    shuffleQuestions: !flagBool(flags, "khong-tron-cau"),
    shuffleOptions: !flagBool(flags, "khong-tron-dap-an"),
    monitorTabSwitch: !flagBool(flags, "khong-giam-sat-tab"),
    maxTabSwitches: flags["gioi-han-chuyen-tab"] !== undefined ? flagInt(flags, "gioi-han-chuyen-tab", 0) : undefined,
    openAt: typeof flags.mo === "string" ? flags.mo : undefined,
    closeAt: typeof flags.dong === "string" ? flags.dong : undefined,
    password: typeof flags["mat-khau"] === "string" ? flags["mat-khau"] : undefined,
    resultVisibility: typeof flags["ket-qua"] === "string" ? flags["ket-qua"] : "immediate",
    showAnswers: !flagBool(flags, "an-dap-an"),
    hideWrongAnswers: flagBool(flags, "an-cau-sai"),
    accessMode: typeof flags["doi-tuong"] === "string" ? flags["doi-tuong"] : "open",
  };
  const data = await callAction(base, "createExamShareLink", { examId: exam.id, config });
  console.log(`Đã tạo link thi cho đề mã ${exam.versionCode} (${exam.title}).`);
  console.log(`Link: ${PUBLIC_URL}/thi/${data.token}`);
  console.log(`ID link: ${data.linkId}`);
}

async function cmdKetQuaLink(base, flags, positional) {
  const ref = positional[0];
  if (!ref) fail("Thiếu token hoặc id link.", "Ví dụ: ht ket-qua-link 4afd76918d8dfc24f903b2ce0b815c099a3b");
  let linkId = Number.parseInt(String(ref), 10);
  if (!Number.isFinite(linkId) || String(linkId) !== String(ref).trim()) {
    const links = await callAction(base, "listExamShareLinks", {});
    const hit = (links.links || []).find((l) => l.token === String(ref).trim());
    if (!hit) fail(`Không tìm thấy link có token "${ref}".`, "Chạy: ht ket-qua-link <id-link> — xem id bằng lệnh liệt kê link trong app, hoặc dán đúng token trong link thi.");
    linkId = hit.id;
  }
  const data = await callAction(base, "getExamLinkResults", { linkId });
  if (!(data.results || []).length) {
    console.log(`Link #${linkId} chưa có lượt làm bài nào.`);
    return;
  }
  console.log(`Kết quả link #${linkId} (${data.results.length} lượt):`);
  for (const r of data.results) {
    const score = r.score === null || r.score === undefined ? "—" : `${(r.score / 100).toFixed(2)}/${(r.total / 100).toFixed(2)}`;
    console.log(`  ${r.studentName}${r.isGuest ? " (khách)" : ""} · ${r.studentClass || "—"} · ${r.status} · điểm ${score} · chuyển tab ${r.tabSwitchCount} lần`);
  }
}

function printHelp() {
  console.log(`ht ${VERSION} — CLI cho app Học Toán Online (hocgihocdi.online)
Chạy mọi thao tác trên app bằng lệnh, không cần bấm nút. Mọi lệnh đều gọi
đúng action của server (POST /actions), nên kết quả giống hệt làm trên web.

CÁCH DÙNG
  ht <lenh> [tùy-chọn] [--base <url>]

ĐĂNG NHẬP (chỉ cần 1 lần)
  ht dang-nhap          Hỏi mật khẩu owner (không hiện chữ khi gõ), lưu phiên
                        vào ~/.ht-cli-session (chmod 600, 30 ngày).
  ht dang-xuat          Xóa phiên đã lưu trên máy này.

LỆNH THÂN THIỆN
  ht tron-de --ma-tran <id> [--so-ma N] [--ma-dau N] [--xuat-ban]
                        Sinh/trộn đề từ ma trận. Mặc định 1 mã đề.
  ht liet-ke-de         Liệt kê ma trận + đề đã tạo.
  ht xem-de <id|mã-đề> [--dap-an]
                        Xem nội dung đề. Thêm --dap-an để in đáp án.
  ht doi-cau --de <id|mã-đề> --cau <vị-trí> [--tim <từ-khóa>]
                        Liệt kê câu phù hợp để đổi câu đó.
  ht doi-cau --de <id|mã-đề> --cau <vị-trí> --chon <id-câu-ngân-hàng>
                        Đổi sang đúng câu đã chọn.
  ht doi-cau --de <id|mã-đề> --cau <vị-trí> --ngau-nhien
                        Bốc ngẫu nhiên một câu phù hợp để đổi ngay.
  ht tao-link-thi --de <id|mã-đề> [--mat-khau X] [--doi-tuong open|registered]
                        [--mo <ISO>] [--dong <ISO>] [--gioi-han-chuyen-tab N]
                        [--khong-tron-cau] [--khong-tron-dap-an]
                        Tạo link thi /thi/<token>. Mặc định: trộn câu + đáp án,
                        giám sát chuyển tab, ai cũng vào được (nhập họ tên + lớp).
  ht ket-qua-link <token-hoặc-id-link>
                        Xem bảng kết quả của một link thi.
  ht goi <tên-action> [--json '{...}']
                        Gọi thẳng một action bất kỳ của server.

VÍ DỤ
  ht tron-de --ma-tran 5 --so-ma 3
  ht xem-de 821 --dap-an
  ht doi-cau --de 821 --cau 3 --ngau-nhien
  ht tao-link-thi --de 821 --doi-tuong registered
  ht goi listQuestionBank --json '{"search":"","limit":0,"offset":0}'

BIẾN MÔI TRƯỜNG
  HT_BASE   Địa chỉ server (mặc định http://localhost:3000 khi chạy trên
            debian-2; đặt HT_BASE=https://hocgihocdi.online để gọi qua mạng).`);
}

// ---------------------------------------------------------------------------
// Điều phối
// ---------------------------------------------------------------------------
async function main() {
  const argv = process.argv.slice(2);
  const { flags, positional } = parseArgs(argv);
  if (flagBool(flags, "help") || flagBool(flags, "h") || positional[0] === "help" || positional.length === 0) {
    printHelp();
    return;
  }
  const base = baseUrl(flags);
  const cmd = positional[0];
  const rest = positional.slice(1);
  try {
    switch (cmd) {
      case "dang-nhap": await cmdDangNhap(base); break;
      case "dang-xuat": await cmdDangXuat(base); break;
      case "goi": await cmdGoi(base, flags, rest); break;
      case "tron-de": await cmdTronDe(base, flags); break;
      case "liet-ke-de": await cmdLietKeDe(base); break;
      case "xem-de": await cmdXemDe(base, flags, rest); break;
      case "doi-cau": await cmdDoiCau(base, flags); break;
      case "tao-link-thi": await cmdTaoLinkThi(base, flags); break;
      case "ket-qua-link": await cmdKetQuaLink(base, flags, rest); break;
      default:
        fail(`Không biết lệnh "${cmd}".`, "Chạy: ht --help   để xem danh sách lệnh.");
    }
  } catch (err) {
    if (err instanceof Error && err.message !== "Lỗi") {
      const msg = err.message || String(err);
      if (!msg.startsWith("Lỗi:")) fail(msg);
    }
    throw err;
  }
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  if (/fetch failed|ECONNREFUSED|ENOTFOUND/i.test(message)) {
    fail("Không kết nối được server.", "Kiểm tra server có đang chạy không (curl http://localhost:3000/healthz trên debian-2), hoặc đặt HT_BASE đúng địa chỉ server.");
  }
  fail(message);
});
