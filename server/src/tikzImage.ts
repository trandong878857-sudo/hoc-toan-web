import { createHash } from "node:crypto"; export const TIKZ_RENDER_VERSION = "tikz-v3"; export const TIKZ_LIBRARIES =
  "calc,arrows.meta,patterns,decorations.pathmorphing,decorations.markings,decorations.pathreplacing,decorations.text,shapes.geometric,positioning,fit,backgrounds,angles,quotes,intersections,matrix";
const FORBIDDEN_TIKZ =
  /\\(input|include|includeonly|openin|openout|read|write|immediate|catcode|csname|endinput|usepackage|documentclass|InputIfFileExists|lstinputlisting|verbatiminput)(?![A-Za-z])|\\begin\{document\}|\\end\{document\}/i;
export function isSafeTikzCode(code: string): boolean { return !FORBIDDEN_TIKZ.test(code); }
export function buildTikzFigureTex(code: string): string { const usesTkzTab = /\\tkzTab/i.test(code); const usesTkzEuclide = /\\tkz(?!Tab)[A-Za-z]/.test(code);
  const uses3dPlot = /\\tdplot/i.test(code); const extra = [usesTkzTab || (!usesTkzEuclide && /\\tkz[A-Za-z]/.test(code))
      ? "\\IfFileExists{tkz-tab.sty}{\\usepackage{tkz-tab}}{}"
      : "", usesTkzEuclide ? "\\IfFileExists{tkz-euclide.sty}{\\usepackage{tkz-euclide}}{}" : "",
    uses3dPlot ? "\\IfFileExists{tikz-3dplot.sty}{\\usepackage{tikz-3dplot}}{}" : "",] .filter(Boolean) .join("\n"); return [
    "\\IfFileExists{standalone.cls}{\\documentclass[tikz,border=4pt]{standalone}}{\\documentclass[12pt]{article}\\usepackage[paperwidth=24cm,paperheight=24cm,margin=0.4cm]{geometry}\\pagestyle{empty}}",
    "\\IfFileExists{vietnam.sty}{\\usepackage[utf8]{vietnam}}{\\usepackage[utf8]{inputenc}\\IfFileExists{t5enc.def}{\\usepackage[T5]{fontenc}}{\\usepackage[T1]{fontenc}}}",
    "\\usepackage{amsmath,amssymb,amsfonts}", "\\IfFileExists{mathrsfs.sty}{\\usepackage{mathrsfs}}{}", "\\usepackage{xcolor}", "\\usepackage{tikz}",
    "\\IfFileExists{pgfplots.sty}{\\usepackage{pgfplots}\\pgfplotsset{compat=1.18}}{}", `\\usetikzlibrary{${TIKZ_LIBRARIES}}`, extra, "\\begin{document}",
    "\\noindent", code.trim(), "\\end{document}", "",] .filter((line) => line !== "") .join("\n"); }
export function tikzImageKey(code: string): string { const hash = createHash("sha256") .update(`${TIKZ_RENDER_VERSION}\n${code.trim()}`) .digest("hex");
  return `tikz/${hash}.png`; }
