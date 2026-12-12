// Warm-up: render every TikZ block in /tmp/warm-tikz-list.json through the
// live getTikzImage action (sequential, one at a time) so the images are
// cached in the blob store before students open the exams.
// Usage on debian-2: node warm-tikz.mjs
// Logs per question id + block: ok (url) / fail. Exits 0 even with failures
// (the summary lists the failed ids for a follow-up).
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const list = JSON.parse(readFileSync("/tmp/warm-tikz-list.json", "utf8"));
const results = [];
let ok = 0;
let fail = 0;
for (const item of list) {
  const started = Date.now();
  const res = spawnSync("/home/lap/bin/ht", ["goi", "getTikzImage", "--json", "-"], {
    input: JSON.stringify({ code: item.code }),
    encoding: "utf8",
    timeout: 120_000,
  });
  let url = null;
  let error = null;
  try {
    url = JSON.parse(res.stdout ?? "").url ?? null;
  } catch {
    error = `unparseable stdout: ${(res.stdout ?? "").slice(0, 200)} / stderr: ${(res.stderr ?? "").slice(0, 200)}`;
  }
  if (res.status !== 0 && !url) error = error ?? `ht exit ${res.status}: ${(res.stderr ?? "").slice(0, 200)}`;
  const ms = Date.now() - started;
  if (url) ok++;
  else fail++;
  results.push({ id: item.id, block: item.block, spotCheck: Boolean(item.spotCheck), ms, url, error });
  console.log(`${url ? "OK  " : "FAIL"} q${item.id}#${item.block}${item.spotCheck ? " (spot-check)" : ""} ${ms}ms ${url ?? error ?? ""}`);
}
writeFileSync("/tmp/warm-tikz-log.json", JSON.stringify(results, null, 1));
const failed = results.filter((r) => !r.url);
console.log(`\nSUMMARY: ${ok} ok, ${fail} failed, ${list.length} blocks total (${new Set(list.map((o) => o.id)).size} questions)`);
if (failed.length) console.log("FAILED:", failed.map((r) => `q${r.id}#${r.block}`).join(", "));
