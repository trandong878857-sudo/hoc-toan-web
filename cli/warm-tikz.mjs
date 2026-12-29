// Warm-up & K5-4 TikZ Validation Gate:
// Render every TikZ block in /tmp/warm-tikz-list.json (or --input <file>) through
// static validation (unsupported packages/commands, pgfmath even-power traps, domain errors)
// AND live getTikzImage / SVG check. Any block that fails static validation or returns an
// empty/failed render is explicitly marked `needs_review` (NEVER `PASS`).
//
// Usage:
//   node cli/warm-tikz.mjs                     (warm + validate via live `ht` CLI)
//   node cli/warm-tikz.mjs --validate-only     (validate static + SVG without calling remote server)
//   bun  cli/warm-tikz.mjs --input list.json --output report.json --validate-only
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const FORBIDDEN_TIKZ_RE =
  /\\(input|include|includeonly|openin|openout|read|write|immediate|catcode|csname|endinput|usepackage|documentclass|InputIfFileExists|lstinputlisting|verbatiminput)(?![A-Za-z])|\\begin\{document\}|\\end\{document\}/i;

const UNSUPPORTED_ENV_RE =
  /\\begin\{(pspicture|circuitikz|chemfig|asy|asypicture|gnuplot|mpost|forest|tikzcd|venndiagram|bchart|smartdiagram|bytefield|karnaugh-map)\}/i;

const UNSUPPORTED_CMD_RE =
  /\\(?:ps(?:set|line|plot|frame|circle|arc|grid|axes|dot|polygon|curve)|chemfig|pgfplotstableread|tdplotsetmaincoords|tdplotdrawarc|tdplotsetrotatedcoords|tz(?:axes|fn|dot|line|node|plot)|gnuplot)\b/i;

const EVEN_POWER_TRAP_RE =
  /(?:^|[,({=+\s])-\s*(?:\\?[xt]|(?:\d+(?:\.\d+)?))\s*\^\s*\{?\s*(?:[2468]|\d*[02468])\s*\}?(?![\d.])/;

/** Kiểm định tĩnh nhanh khớp luật server/src/tikzValidator.ts cho warm-tikz CLI */
export function validateTikzBlockStatic(rawCode) {
  const code = String(rawCode ?? "").trim();
  const reasons = [];
  if (!code || !code.includes("\\begin{tikzpicture}") || !code.includes("\\end{tikzpicture}")) {
    reasons.push("TIKZ_UNBALANCED_ENV: Thiếu cặp \\begin{tikzpicture}...\\end{tikzpicture}");
  }
  if (FORBIDDEN_TIKZ_RE.test(code)) {
    reasons.push("TIKZ_UNSAFE_TEX: Chứa lệnh TeX cấm (\\usepackage, \\input, \\write...)");
  }
  const envHit = code.match(UNSUPPORTED_ENV_RE);
  if (envHit) {
    reasons.push(`TIKZ_UNSUPPORTED_PACKAGE_OR_ENV: Môi trường không hỗ trợ (${envHit[0]})`);
  }
  const cmdHit = code.match(UNSUPPORTED_CMD_RE);
  if (cmdHit) {
    reasons.push(`TIKZ_UNSUPPORTED_COMMAND: Lệnh ngoài danh mục hỗ trợ (${cmdHit[0]})`);
  }
  // Bẫy pgfmath lũy thừa chẵn trên số/biến âm trong lệnh plot/addplot/tkzFct/pgfmath
  const plotRe = /(?:\\addplot3?(?:\s*\[[^\]]*\])?\s*(?:\{([^}]*)\}|([^;]+))|plot\s*(?:\[[^\]]*\])?\s*\(([^)]+)\)|\\tkzFct\s*(?:\[[^\]]*\])?\s*\{([^}]*)\}|\\pgfmath(?:parse|setmacro(?:\s*\{\\[A-Za-z]+\})?)\s*\{([^}]*)\})/g;
  let m;
  while ((m = plotRe.exec(code)) !== null) {
    const expr = (m[1] || m[2] || m[3] || m[4] || m[5] || "").trim();
    if (expr && EVEN_POWER_TRAP_RE.test(expr)) {
      reasons.push(`TIKZ_PGFMATH_EVEN_POWER_TRAP: Lỗi pgfmath lũy thừa chẵn (${expr.slice(0, 80)})`);
    }
    if (expr && (/\/\s*0(?![.\d])/.test(expr) || /sqrt\s*\(\s*-\s*\d/.test(expr))) {
      reasons.push(`TIKZ_PGFMATH_DOMAIN_OR_EXPR_ERROR: Biểu thức toán bất hợp lệ (${expr.slice(0, 80)})`);
    }
  }
  // Kiểm tra cân bằng ngoặc {}
  let depth = 0;
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === "\\") { i += 1; continue; }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth < 0) { reasons.push("TIKZ_UNBALANCED_BRACES: Thừa ngoặc đóng '}'"); break; }
    }
  }
  if (depth > 0) reasons.push(`TIKZ_UNBALANCED_BRACES: Thiếu ${depth} ngoặc đóng '}'`);

  return {
    ok: reasons.length === 0,
    status: reasons.length === 0 ? "pass" : "needs_review",
    reasons,
  };
}

function parseCliArgs(argv) {
  const out = {
    input: "/tmp/warm-tikz-list.json",
    output: "/tmp/warm-tikz-log.json",
    validateOnly: false,
    htBin: process.env.HT_BIN || "/home/lap/bin/ht",
  };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--validate-only") out.validateOnly = true;
    else if (a === "--input" && argv[i + 1]) out.input = argv[++i];
    else if (a === "--output" && argv[i + 1]) out.output = argv[++i];
    else if (a === "--ht" && argv[i + 1]) out.htBin = argv[++i];
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const opts = parseCliArgs(process.argv);
  const list = JSON.parse(readFileSync(opts.input, "utf8"));
  const results = [];
  let ok = 0;
  let needsReview = 0;
  for (const item of list) {
    const started = Date.now();
    const staticCheck = validateTikzBlockStatic(item.code);
    let url = null;
    let error = null;
    let verdict = staticCheck.status;

    if (!staticCheck.ok) {
      error = staticCheck.reasons.join(" | ");
      verdict = "needs_review";
    } else if (!opts.validateOnly) {
      const res = spawnSync(opts.htBin, ["goi", "getTikzImage", "--json", "-"], {
        input: JSON.stringify({ code: item.code }),
        encoding: "utf8",
        timeout: 120_000,
      });
      try {
        url = JSON.parse(res.stdout ?? "").url ?? null;
      } catch {
        error = `unparseable stdout: ${(res.stdout ?? "").slice(0, 200)} / stderr: ${(res.stderr ?? "").slice(0, 200)}`;
      }
      if (res.status !== 0 && !url) error = error ?? `ht exit ${res.status}: ${(res.stderr ?? "").slice(0, 200)}`;
      if (!url) {
        verdict = "needs_review";
        error = error ?? "getTikzImage returned empty url (render failed)";
      }
    }

    const ms = Date.now() - started;
    if (verdict === "pass") ok++;
    else needsReview++;
    results.push({
      id: item.id,
      block: item.block,
      spotCheck: Boolean(item.spotCheck),
      status: verdict,
      ms,
      url,
      error,
    });
    console.log(
      `${verdict === "pass" ? "PASS        " : "NEEDS_REVIEW"} q${item.id}#${item.block}${item.spotCheck ? " (spot-check)" : ""} ${ms}ms ${url ?? error ?? ""}`,
    );
  }
  writeFileSync(opts.output, JSON.stringify(results, null, 2));
  const flagged = results.filter((r) => r.status !== "pass");
  console.log(
    `\nSUMMARY: ${ok} pass, ${needsReview} needs_review, ${list.length} blocks total (${new Set(list.map((o) => o.id)).size} questions)`,
  );
  if (flagged.length) {
    console.log("NEEDS_REVIEW:", flagged.map((r) => `q${r.id}#${r.block}`).join(", "));
  }
}
