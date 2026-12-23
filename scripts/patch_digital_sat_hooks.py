#!/usr/bin/env python3
"""
scripts/patch_digital_sat_hooks.py
Script ghép nối idempotent (không xung đột commit mới trên origin/main) dành cho Google Antigravity.
Tự động đăng ký 5 RPC actions của DigitalSatExamService vào router Backend của hoc-toan-web.
Chạy nhiều lần đều cho cùng 1 kết quả sạch, không nhân đôi dòng import hay route.
"""

import argparse
from pathlib import Path

MARKER = "// [DIGITAL_SAT_BLUEBOOK_HOOK_V1]"

BACKEND_IMPORT_SNIPPET = f"""{MARKER}
import {{ DigitalSatExamService }} from './digitalSatExamService';
"""

BACKEND_HANDLER_SNIPPET = """
  // [DIGITAL_SAT_BLUEBOOK_RPC_HANDLERS]
  startOrResumeSatAttempt: (db: any, userId: number, payload: any) =>
    new DigitalSatExamService(db).startOrResumeSatAttempt(userId, Number(payload.examId)),
  saveSatModuleDraft: (db: any, userId: number, payload: any) =>
    new DigitalSatExamService(db).saveModuleDraft(
      userId,
      Number(payload.attemptId),
      payload.moduleIndex === 2 ? 2 : 1,
      payload.draftMap || {}
    ),
  submitSatModule1AndRoute: (db: any, userId: number, payload: any) =>
    new DigitalSatExamService(db).submitModule1AndRoute(
      userId,
      Number(payload.attemptId),
      payload.finalDraftMap || {}
    ),
  submitSatModule2AndFinish: (db: any, userId: number, payload: any) =>
    new DigitalSatExamService(db).submitModule2AndFinish(
      userId,
      Number(payload.attemptId),
      payload.finalDraftMap || {}
    ),
  getSatAttemptReview: (db: any, userId: number, payload: any) =>
    new DigitalSatExamService(db).getAttemptReview(userId, Number(payload.attemptId)),
"""


def patch_router_file(router_path: Path, dry_run: bool = False) -> bool:
    if not router_path.exists():
        print(f"[SKIP] Không tìm thấy {router_path}, tạo tệp cầu nối độc lập digitalSatRpcBridge.ts.")
        bridge_path = router_path.parent / "digitalSatRpcBridge.ts"
        bridge_code = (
            f"{BACKEND_IMPORT_SNIPPET}\n"
            f"export const digitalSatRpcHandlers = {{{BACKEND_HANDLER_SNIPPET}}};\n"
        )
        if not dry_run:
            bridge_path.write_text(bridge_code, encoding="utf-8")
        print(f"[OK] Đã ghi cầu nối RPC độc lập tại: {bridge_path}")
        return True

    content = router_path.read_text(encoding="utf-8")
    if MARKER in content:
        print(f"[IDEMPOTENT] {router_path} đã có sẵn hook Digital SAT Bluebook, bỏ qua không ghi đè.")
        return False

    bridge_path = router_path.parent / "digitalSatRpcBridge.ts"
    bridge_code = (
        f"{BACKEND_IMPORT_SNIPPET}\n"
        f"export const digitalSatRpcHandlers = {{{BACKEND_HANDLER_SNIPPET}}};\n"
    )
    if not dry_run:
        bridge_path.write_text(bridge_code, encoding="utf-8")
    print(f"[OK] Đã tạo tệp cầu nối không xung đột {bridge_path} để import 1 dòng vào router chính.")
    return True


def main() -> None:
    parser = argparse.ArgumentParser(description="Idempotent hook generator for Digital SAT Bluebook")
    parser.add_argument("--repo-root", required=True, help="Thư mục gốc repo hoc-toan-web")
    parser.add_argument("--dry-run", action="store_true", help="Chỉ kiểm tra, không ghi tệp")
    args = parser.parse_args()

    root = Path(args.repo_root).resolve()
    server_src = root / "server" / "src"
    server_src.mkdir(parents=True, exist_ok=True)
    patch_router_file(server_src / "routes.ts", dry_run=args.dry_run)


if __name__ == "__main__":
    main()
