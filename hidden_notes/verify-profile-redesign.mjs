// Verify: thiết kế lại khu vực hồ sơ học sinh (3 điểm Alpha gật 04/12).
// Chạy: bun hidden_notes/verify-profile-redesign.mjs [--live]
//   - Không --live: kiểm tra mã nguồn repo + bundle dist local.
//   - --live: kiểm tra bundle live + healthz + các URL chính.
// Không động tới dữ liệu thật, không migration.
import { readFileSync, existsSync } from "node:fs";

const live = process.argv.includes("--live");
const root = new URL("..", import.meta.url).pathname;
let pass = 0, fail = 0;
function check(name, ok, detail = "") {
  if (ok) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ""}`); }
}
const read = (p) => readFileSync(`${root}${p}`, "utf8");

const app = read("client/src/App.tsx");
const lib = read("client/src/ExamLibrary.tsx");
const css = read("client/src/theme.css");

if (!live) {
  // 1. Một lớp tại một thời điểm: mở form thì đóng panel.
  check("openProfileForm đóng panel trước khi mở form",
    /const openProfileForm = \(nextMode[^)]*\) => \{[^}]*setProfilePanelOpen\(false\);[^}]*setProfileFormOpen\(true\)/.test(app));
  // 2. Nút avatar không mở panel khi form đang mở.
  check("nút avatar bị chặn khi form đang mở",
    /if \(!profileFormOpen\) setProfilePanelOpen\(true\)/.test(app));
  // 3. Chỉ đúng 1 chỗ setProfilePanelOpen(true) (nút avatar).
  check("chỉ 1 đường mở panel (nút avatar)",
    (app.match(/setProfilePanelOpen\(true\)/g) || []).length === 1);
  // 4. Form hồ sơ: trường đã lưu thì hiện dòng tóm tắt + Đổi trường, không xổ 2 ô chọn.
  check("form hiện dòng tóm tắt khi trường đã lưu",
    /schoolSaved && !editingSchool \? <div className="field"><span>Trường của em<\/span>/.test(app)
    && /Đổi trường<\/button>/.test(app));
  check("2 ô chọn tỉnh/trường chỉ render khi chưa lưu hoặc đang sửa",
    /: <>\s*<Field label="Tỉnh \/ Thành phố">/.test(app));
  check("nút Đổi trường trong form xổ sẵn phần trường (editSchool)",
    /initialEditSchool/.test(app) && /useState\(initialEditSchool \?\? false\)/.test(app));
  // 5. Thẻ Trường của em: đã lưu thì bỏ form lưu, chỉ còn Đổi trường.
  check("thẻ thư viện nhận onEditProfile",
    /StudentSchoolCard list=\{data\} accessCode=\{accessCode\} sessionToken=\{sessionToken\} onEditProfile=\{onEditProfile\}/.test(lib));
  check("thẻ thư viện khi đã lưu thì không render nút Lưu trường của em",
    /schoolSaved \? <div className="row-actions">\s*<button type="button" className="secondary" onClick=\{\(\) => onEditProfile\?\.?\(\{ editSchool: true \}\)\}>Đổi trường<\/button>/.test(lib));
  check("thẻ thư viện khi chưa lưu vẫn giữ form lưu (đường dự phòng)",
    /: <>\s*<div className="library-meta-grid">/.test(lib));
  check("ExamLibrary truyền editSchool: true cho nút Đổi trường",
    /onEditProfile\?\.?\(\{ editSchool: true \}\)/.test(lib));
  check("chip hoàn thiện hồ sơ không truyền nhầm MouseEvent làm options",
    /onClick=\{\(\) => onEditProfile\(\)\}>Hoàn thiện hồ sơ/.test(lib));
  // 6. CSS dòng tóm tắt tồn tại.
  check("CSS .profile-school-summary tồn tại", /\.profile-school-summary \{/.test(css));
  // 7. Không phá các sửa vừa live: radio, *, sổ tỉnh/trường, listMyClasses.
  check("giữ sửa radio dồn chữ (.field :not radio/checkbox)",
    /\.field input:not\(\[type="radio"\]\):not\(\[type="checkbox"\]\)/.test(css));
  check("giữ dấu * đỏ + chặn lưu khi thiếu khối/mục đích",
    /required-mark/.test(app) && /Em vui lòng chọn khối lớp đang học/.test(app));
  check("giữ sổ tỉnh/trường dùng chung ProvinceSelect/SchoolCombobox",
    /ProvinceSelect list=\{libraryList\.data\}/.test(app) && /SchoolCombobox value=\{school\}/.test(app));
  check("giữ sửa listMyClasses/requestClassJoin (|| undefined, không \"\")",
    !/listMyClasses\(\{ accessCode: accessCode \?\? "", sessionToken: sessionToken \?\? "" \}\)/.test(app)
    && !/requestClassJoin\(\{ classCode: code\.trim\(\)\.toUpperCase\(\), accessCode: accessCode \?\? "", sessionToken: sessionToken \?\? "" \}\)/.test(app));
  // 8. Bundle local chứa chuỗi mới.
  const distJs = `${root}client/dist/assets/`;
  const { readdirSync } = await import("node:fs");
  const jsFile = readdirSync(distJs).find((f) => /^index-.*\.js$/.test(f));
  check("tìm thấy bundle dist local", Boolean(jsFile));
  if (jsFile) {
    const bundle = readFileSync(`${distJs}${jsFile}`, "utf8");
    check("bundle local chứa 'Đổi trường'", bundle.includes("Đổi trường"));
    check("bundle local chứa 'profile-school-summary'", bundle.includes("profile-school-summary"));
    check("bundle local vẫn chứa các sửa trước (Em đã có tài khoản / required-mark)",
      bundle.includes("Em đã có tài khoản") && bundle.includes("required-mark"));
  }
} else {
  const home = await (await fetch("https://hocgihocdi.online/")).text();
  const jsMatch = home.match(/\/assets\/index-[^"]+\.js/);
  check("trang chủ tải được + có bundle JS", Boolean(jsMatch));
  const bundle = jsMatch ? await (await fetch(`https://hocgihocdi.online${jsMatch[0]}`)).text() : "";
  check("bundle live chứa 'Đổi trường'", bundle.includes("Đổi trường"));
  check("bundle live chứa 'profile-school-summary'", bundle.includes("profile-school-summary"));
  check("bundle live vẫn chứa sửa trước (Em đã có tài khoản / required-mark)",
    bundle.includes("Em đã có tài khoản") && bundle.includes("required-mark"));
  const health = await (await fetch("https://hocgihocdi.online/healthz")).json();
  check("healthz ok", health?.ok === true);
  for (const [name, url] of [["/thu-vien", "https://hocgihocdi.online/thu-vien"], ["link thi 821", "https://hocgihocdi.online/thi/4afd76918d8dfc24f903b2ce0b815c099a3b"]]) {
    const res = await fetch(url);
    check(`${name} trả 200`, res.status === 200, `got ${res.status}`);
  }
}

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
