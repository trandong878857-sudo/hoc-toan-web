// Ảnh TikZ biên dịch phía máy chủ: dựng tài liệu LaTeX tự thích ứng
// (ưu tiên standalone.cls, tự động chuyển sang article.cls khổ rộng pagestyle{empty}
// kết hợp cắt viền trắng chuẩn pixel trong tikzCompile.ts khi máy chủ thiếu gói standalone/vietnam).
import { createHash } from "node:crypto";

/** Đổi pipeline render thì tăng số này để mọi hình vẽ lại từ đầu. */
export const TIKZ_RENDER_VERSION = "tikz-v3";

/** Thư viện TikZ dùng trong preamble của đề (EXAM_TEX_PREAMBLE) — hình
 *  nào cũng nạp đủ bộ này để khớp bản in PDF. */
export const TIKZ_LIBRARIES =
  "calc,arrows.meta,patterns,decorations.pathmorphing,decorations.markings,decorations.pathreplacing,decorations.text,shapes.geometric,positioning,fit,backgrounds,angles,quotes,intersections,matrix";

/** Lệnh TeX nguy hiểm khi biên dịch mã do người dùng gửi: đọc/ghi file
 *  hoặc chạy lệnh ngoài. -no-shell-escape đã chặn \write18, nhưng chặn
 *  thêm ở đây để mã độc không đọc được file trên máy chủ rồi in ra ảnh. */
const FORBIDDEN_TIKZ =
  /\\(input|include|includeonly|openin|openout|read|write|immediate|catcode|csname|endinput|usepackage|documentclass|InputIfFileExists|lstinputlisting|verbatiminput)(?![A-Za-z])|\\begin\{document\}|\\end\{document\}/i;

export function isSafeTikzCode(code: string): boolean {
  return !FORBIDDEN_TIKZ.test(code);
}

/** Dựng tài liệu LaTeX đầy đủ từ một khối \begin{tikzpicture}...\end{tikzpicture}.
 *  Tự thích ứng cả trên môi trường TeX Live đầy đủ lẫn TeX Live rút gọn trong Docker/Debian
 *  (không phụ thuộc cứng vào standalone.cls hay vietnam.sty). */
export function buildTikzFigureTex(code: string): string {
  const usesTkzTab = /\\tkzTab/i.test(code);
  const usesTkzEuclide = /\\tkz(?!Tab)[A-Za-z]/.test(code);
  const uses3dPlot = /\\tdplot/i.test(code);
  const extra = [
    usesTkzTab || (!usesTkzEuclide && /\\tkz[A-Za-z]/.test(code))
      ? "\\IfFileExists{tkz-tab.sty}{\\usepackage{tkz-tab}}{}"
      : "",
    usesTkzEuclide ? "\\IfFileExists{tkz-euclide.sty}{\\usepackage{tkz-euclide}}{}" : "",
    uses3dPlot ? "\\IfFileExists{tikz-3dplot.sty}{\\usepackage{tikz-3dplot}}{}" : "",
  ]
    .filter(Boolean)
    .join("\n");

  return [
    "\\IfFileExists{standalone.cls}{\\documentclass[tikz,border=4pt]{standalone}}{\\documentclass[12pt]{article}\\usepackage[paperwidth=24cm,paperheight=24cm,margin=0.4cm]{geometry}\\pagestyle{empty}}",
    "\\IfFileExists{vietnam.sty}{\\usepackage[utf8]{vietnam}}{\\usepackage[utf8]{inputenc}\\IfFileExists{t5enc.def}{\\usepackage[T5]{fontenc}}{\\usepackage[T1]{fontenc}}}",
    "\\usepackage{amsmath,amssymb,amsfonts}",
    "\\IfFileExists{mathrsfs.sty}{\\usepackage{mathrsfs}}{}",
    "\\usepackage{xcolor}",
    "\\usepackage{tikz}",
    "\\IfFileExists{pgfplots.sty}{\\usepackage{pgfplots}\\pgfplotsset{compat=1.18}}{}",
    `\\usetikzlibrary{${TIKZ_LIBRARIES}}`,
    extra,
    "\\begin{document}",
    "\\noindent",
    code.trim(),
    "\\end{document}",
    "",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

/** Key blob cho ảnh của một mã TikZ: tikz/<sha256(version + mã)>.png. */
export function tikzImageKey(code: string): string {
  const hash = createHash("sha256")
    .update(`${TIKZ_RENDER_VERSION}\n${code.trim()}`)
    .digest("hex");
  return `tikz/${hash}.png`;
}
