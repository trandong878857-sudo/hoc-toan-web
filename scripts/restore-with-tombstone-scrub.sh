#!/usr/bin/env bash
# restore-with-tombstone-scrub.sh — Khôi phục Backup kèm Cổng Quét Xóa Trẻ Em (Restore Scrub Gate — Hợp đồng v9.9)
# Đảm bảo dữ liệu PII trẻ em đã xóa trong 30 ngày qua KHÔNG BAO GIỜ hồi sinh từ bản backup cũ!
set -euo pipefail

RESTORED_DB="${1:?Cách dùng: $0 <duong-dan-app.db-vua-giai-ma> <duong-dan-worm-tombstones.json>}"
TOMBSTONES_JSON="${2:?Thiếu tệp danh sách erasure_tombstones kéo từ External WORM}"

echo "[1/3] Chạy Restore Scrub Gate quét xóa toàn bộ student_id khớp erasure_tombstones..."
bun -e '
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import { runRestoreTombstoneScrubGateDb } from "./server/src/policy/kmsAndLifecycle";

const dbPath = process.argv[1];
const tombPath = process.argv[2];
const safeParseTomb = (s: string): string[] => { try { return JSON.parse(s); } catch (e) { throw e; } };
const hashes = new Set<string>(safeParseTomb(readFileSync(tombPath, "utf8")));
const sqlite = new Database(dbPath);
const res = runRestoreTombstoneScrubGateDb(sqlite as any, {
  wormTombstoneHashes: hashes,
  tombstonePepper: process.env.HGHD_TOMBSTONE_PEPPER ?? "hghd-v99-tombstone-pepper",
  nowMs: Date.now(),
});
const fk = sqlite.query("PRAGMA foreign_key_check").all();
sqlite.close();
console.log("[scrub] Đã quét sạch", res.scrubbedStudentIds.length, "hồ sơ đã xóa · FK errors =", fk.length);
if (fk.length > 0) process.exit(1);
' "${RESTORED_DB}" "${TOMBSTONES_JSON}"

echo "[2/3] Tạo sẵn tệp rỗng app.db-wal và app.db-shm (chmod 600) chống bẫy Docker tạo thư mục (AGENTS.md)..."
touch "${RESTORED_DB}-wal" "${RESTORED_DB}-shm"
chmod 600 "${RESTORED_DB}" "${RESTORED_DB}-wal" "${RESTORED_DB}-shm"

echo "[3/3] Hoàn tất Restore Scrub Gate an toàn — đã sẵn sàng mở cổng 127.0.0.1:3000."
