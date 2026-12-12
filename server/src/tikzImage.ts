// Anh TikZ bien dich phia may chu: dung tai lieu standalone tu ma TikZ
// goc, dat ten file theo ham bam noi dung de khong bao gio nham anh.
// Ma TikZ goc trong DB moi la goc that; anh chi la cache dan xuat.
import { createHash } from "node:crypto";

/** Doi pipeline render thi tang so nay de moi hinh ve lai tu dau. */
export const TIKZ_RENDER_VERSION = "tikz-v1";

/** Thu vien TikZ dung trong preamble cua de (EXAM_TEX_PREAMBLE) — hinh
 *  nao cung nap du bo nay de khop ban in PDF. */
export const TIKZ_LIBRARIES =
  "calc,arrows.meta,patterns,decorations.pathmorphing,decorations.markings,decorations.pathreplacing,decorations.text,shapes.geometric,positioning,fit,backgrounds,angles,quotes,intersections,matrix";

/** Lenh TeX nguy hiem khi bien dich ma do nguoi dung gui: doc/ghi file
 *  hoac chay lenh ngoai. -no-shell-escape da chan \write18, nhung chan
 *  them o day de ma doc khong doc duoc file tren may chu roi in ra anh
 *  (vd \input{.../owner.json} de lay hash mat khau). */
const FORBIDDEN_TIKZ =
  /\\(input|include|includeonly|openin|openout|read|write|immediate|catcode|csname|endinput|usepackage|documentclass|InputIfFileExists|lstinputlisting|verbatiminput)(?![A-Za-z])|\\begin\{document\}|\\end\{document\}/i;

export function isSafeTikzCode(code: string): boolean {
  return !FORBIDDEN_TIKZ.test(code);
}

/** Dung tai lieu LaTeX standalone day du tu mot khoi \begin{tikzpicture}
 *  ... \end{tikzpicture}. Goi vietnam (T5) de nhan tieng Viet ra du dau,
 *  nhu preamble cua de. Goi tkz-tab / pgfplots chi nap khi ma dung toi. */
export function buildTikzFigureTex(code: string): string {
  const extra = [
    /\\tkz[A-Za-z]/.test(code) ? "\\usepackage{tkz-tab}" : "",
    /\\addplot\b|\\begin\{axis\}/.test(code)
      ? "\\usepackage{pgfplots}\n\\pgfplotsset{compat=1.18}"
      : "",
  ]
    .filter(Boolean)
    .join("\n");
  return [
    "\\documentclass[tikz,border=4pt]{standalone}",
    "\\usepackage[utf8]{vietnam}",
    "\\usepackage{amsmath,amssymb}",
    "\\usepackage{tikz}",
    `\\usetikzlibrary{${TIKZ_LIBRARIES}}`,
    extra,
    "\\begin{document}",
    code.trim(),
    "\\end{document}",
    "",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

/** Key blob cho anh cua mot ma TikZ: tikz/<sha256(v1 + ma)>.png — cung
 *  ma thi cung file (khong trung lap), khac ma thi khac file (khong
 *  nham). Ma da trim truoc khi bam de khoang trang thua khong tao file
 *  moi. */
export function tikzImageKey(code: string): string {
  const hash = createHash("sha256")
    .update(`${TIKZ_RENDER_VERSION}\n${code}`)
    .digest("hex");
  return `tikz/${hash}.png`;
}
