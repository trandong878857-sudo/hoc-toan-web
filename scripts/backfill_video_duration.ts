#!/usr/bin/env bun
// ==============================================================================
// Đợt 5.3 (C1 + B7): Script backfill idempotent cột `solution_videos.duration_sec`
// - Chỉ đọc tối đa 64 KB đầu + 64 KB cuối mỗi tệp MP4 nội bộ (0 ffprobe, 0 full-RAM).
// - Mặc định chạy chế độ `--dry-run` (chỉ đọc & thống kê, 0 ghi SQLite).
// - Truyền `--apply` để cập nhật `duration_sec` (số giây nguyên dương >= 1).
// - Video thiếu tệp / lỗi / không phải MP4 nội bộ giữ `duration_sec = NULL` (KHÔNG gán 0).
//
// Ví dụ:
//   bun run scripts/backfill_video_duration.ts --db /srv/hoc-toan/app.db --blobs-dir /srv/hoc-toan/blobs
//   bun run scripts/backfill_video_duration.ts --db /srv/hoc-toan/app.db --blobs-dir /srv/hoc-toan/blobs --apply
// ==============================================================================
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { readMp4DurationSec } from "../server/src/mp4Duration";

function getArgValue(args: string[], flag: string): string | null {
  const idx = args.indexOf(flag);
  if (idx >= 0 && args[idx + 1] && !args[idx + 1]!.startsWith("--")) {
    return args[idx + 1]!;
  }
  return null;
}

function resolveCandidateFilePath(
  row: { video_blob_key: string | null; video_url: string | null },
  blobsDirs: string[],
  casioDirs: string[],
): { kind: "local"; path: string } | { kind: "external" } | { kind: "missing" } {
  const blobKey = String(row.video_blob_key ?? "").trim().replace(/^\/+/, "");
  const rawUrl = String(row.video_url ?? "").trim();

  // 1) Ưu tiên blob key trực tiếp trong thư mục blobs
  if (blobKey) {
    const cleanKey = blobKey.replace(/\.\./g, "");
    for (const dir of blobsDirs) {
      for (const candidate of [join(dir, cleanKey), join(dir, "videos", cleanKey)]) {
        if (existsSync(candidate)) return { kind: "local", path: candidate };
      }
    }
  }

  // 2) Url nội bộ (/media/..., /blobs/..., /casio-videos/..., hoặc đường dẫn tương đối)
  if (!rawUrl) return { kind: "missing" };
  if (/^https?:\/\//i.test(rawUrl)) {
    // URL ngoài (YouTube / Google Drive / CDN ngoài) -> không đọc cục bộ
    return { kind: "external" };
  }

  const cleanPath = rawUrl.split("?")[0]!.split("#")[0]!.trim();
  const safePath = cleanPath.replace(/\.\./g, "");

  if (safePath.startsWith("/media/") || safePath.startsWith("/blobs/")) {
    const rel = safePath.replace(/^\/(media|blobs)\//, "");
    for (const dir of blobsDirs) {
      for (const candidate of [join(dir, rel), join(dir, "videos", rel)]) {
        if (existsSync(candidate)) return { kind: "local", path: candidate };
      }
    }
    return { kind: "missing" };
  }

  if (safePath.startsWith("/casio-videos/")) {
    const rel = safePath.replace(/^\/casio-videos\//, "");
    for (const dir of casioDirs) {
      const candidate = join(dir, rel);
      if (existsSync(candidate)) return { kind: "local", path: candidate };
    }
    for (const dir of blobsDirs) {
      const candidate = join(dir, "casio-videos", rel);
      if (existsSync(candidate)) return { kind: "local", path: candidate };
    }
    return { kind: "missing" };
  }

  // Fallback: thử tìm theo tên tệp tương đối trong blobsDirs
  const stripped = safePath.replace(/^\/+/, "");
  for (const dir of blobsDirs) {
    for (const candidate of [join(dir, stripped), join(dir, "videos", stripped)]) {
      if (existsSync(candidate)) return { kind: "local", path: candidate };
    }
  }
  return { kind: "missing" };
}

export async function runVideoDurationBackfill(opts: {
  dbPath: string;
  blobsDir?: string;
  casioDir?: string;
  apply: boolean;
  limit?: number;
}) {
  const sqlite = new Database(opts.dbPath, opts.apply ? undefined : { readonly: true });
  try {
    sqlite.exec("PRAGMA busy_timeout = 5000;");
  } catch {}

  const cols = (sqlite.query(`PRAGMA table_info(solution_videos)`).all() as Array<{ name: string }>).map(
    (c) => c.name,
  );
  const hasDurationCol = cols.includes("duration_sec");
  if (!hasDurationCol) {
    if (opts.apply) {
      sqlite.exec(`ALTER TABLE solution_videos ADD COLUMN duration_sec INTEGER`);
    } else {
      sqlite.close();
      return {
        mode: "dry-run" as const,
        dbPath: opts.dbPath,
        note: "Cột solution_videos.duration_sec chưa tồn tại (sẽ được tự động tạo khi server boot hoặc chạy với --apply).",
        scanned: 0,
        wouldUpdate: 0,
        updated: 0,
        missingFile: 0,
        unreadable: 0,
        skippedExternal: 0,
        totalBytesRead: 0,
      };
    }
  }

  const limitSql = opts.limit && opts.limit > 0 ? `LIMIT ${Math.trunc(opts.limit)}` : "";
  const rows = sqlite
    .query(
      `SELECT id, video_blob_key, video_url FROM solution_videos WHERE duration_sec IS NULL ORDER BY id ASC ${limitSql}`,
    )
    .all() as Array<{ id: number; video_blob_key: string | null; video_url: string | null }>;

  const blobsDirs = [
    opts.blobsDir ? resolve(opts.blobsDir) : null,
    process.env.BLOBS_DIR?.trim() ? resolve(process.env.BLOBS_DIR.trim()) : null,
    "/srv/hoc-toan/blobs",
    resolve(process.cwd(), "blobs"),
  ].filter((d): d is string => Boolean(d));

  const casioDirs = [
    opts.casioDir ? resolve(opts.casioDir) : null,
    "/srv/hoc-toan/blobs/casio-videos",
    resolve(process.cwd(), "client", "public", "casio-videos"),
    resolve(process.cwd(), "blobs", "casio-videos"),
  ].filter((d): d is string => Boolean(d));

  let wouldUpdate = 0;
  let updated = 0;
  let missingFile = 0;
  let unreadable = 0;
  let skippedExternal = 0;
  let totalBytesRead = 0;

  const updateStmt = opts.apply
    ? sqlite.prepare(`UPDATE solution_videos SET duration_sec = ? WHERE id = ? AND duration_sec IS NULL`)
    : null;

  for (const row of rows) {
    const resolved = resolveCandidateFilePath(row, blobsDirs, casioDirs);
    if (resolved.kind === "external") {
      skippedExternal += 1;
      continue;
    }
    if (resolved.kind === "missing") {
      missingFile += 1;
      continue;
    }
    const { durationSec, bytesRead } = await readMp4DurationSec(resolved.path);
    totalBytesRead += bytesRead;
    if (durationSec !== null && durationSec > 0) {
      wouldUpdate += 1;
      if (opts.apply && updateStmt) {
        updateStmt.run(durationSec, row.id);
        updated += 1;
      }
    } else {
      unreadable += 1;
    }
  }

  sqlite.close();
  return {
    mode: opts.apply ? ("apply" as const) : ("dry-run" as const),
    dbPath: opts.dbPath,
    scanned: rows.length,
    wouldUpdate,
    updated,
    missingFile,
    unreadable,
    skippedExternal,
    totalBytesRead,
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const dbPath = resolve(
    getArgValue(args, "--db") ?? process.env.APP_DB_PATH?.trim() ?? resolve(process.cwd(), "app.db"),
  );
  const blobsDir = getArgValue(args, "--blobs-dir") ?? undefined;
  const casioDir = getArgValue(args, "--casio-dir") ?? undefined;
  const limitRaw = getArgValue(args, "--limit");
  const limit = limitRaw ? Number(limitRaw) : undefined;
  const apply = args.includes("--apply") && !args.includes("--dry-run");

  const report = await runVideoDurationBackfill({ dbPath, blobsDir, casioDir, apply, limit });
  console.log(JSON.stringify(report, null, 2));
}
