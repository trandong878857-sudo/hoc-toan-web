#!/usr/bin/env bash
set -euo pipefail

BUNDLE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="${1:-}"

if [[ -z "${REPO_DIR}" || ! -d "${REPO_DIR}/.git" ]]; then
  echo "Cách dùng: bash $0 /duong/dan/toi/hoc-toan-web [--no-push]" >&2
  exit 1
fi

NO_PUSH=0
if [[ "${2:-}" == "--no-push" ]]; then
  NO_PUSH=1
fi

echo "=== [1/5] Đồng bộ nhánh main của kho hoc-toan-web ==="
cd "${REPO_DIR}"
git checkout main
git fetch origin main
git pull --ff-only origin main

echo "=== [2/5] Áp mã nguồn MathType Equation.DSMT4 (16 tệp) ==="
if git am --3way "${BUNDLE_DIR}/0001-feat-mathtype-equation-dsmt4-debian13.patch"; then
  echo " -> Đã áp bản vá Git thành công."
else
  git am --abort 2>/dev/null || true
  cp -rf "${BUNDLE_DIR}/hoc-toan-web-files/"* "${REPO_DIR}/"
  chmod +x "${REPO_DIR}/scripts/install-mathtype-debian13.sh"
  git add -A
  if ! git diff --cached --quiet; then
    git commit -m "feat(mathtype): add Equation.DSMT4 MTEF v5 + Vector WMF engine, OMML/TeX converter, /api/mathtype routes & Debian 13 installer"
  fi
fi

echo "=== [3/5] Cài đặt LibreOffice + 23 font gốc MathType 6.9d + mathtype-docx trên Debian 13 ==="
if [[ "${EUID:-$(id -u)}" -eq 0 ]]; then
  bash "${REPO_DIR}/scripts/install-mathtype-debian13.sh" --fonts-dir "${BUNDLE_DIR}/mathtype-fonts"
elif command -v sudo >/dev/null 2>&1; then
  sudo bash "${REPO_DIR}/scripts/install-mathtype-debian13.sh" --fonts-dir "${BUNDLE_DIR}/mathtype-fonts"
else
  bash "${REPO_DIR}/scripts/install-mathtype-debian13.sh" --user --no-apt --fonts-dir "${BUNDLE_DIR}/mathtype-fonts"
fi

echo "=== [4/5] Chạy kiểm tra Typecheck, 2.421 kiểm thử MathType & Build Client ==="
bun run typecheck
bun test server/src/mathtype.test.ts
bun run build:client

if [[ "${NO_PUSH}" -eq 0 ]]; then
  echo "=== [5/5] Đẩy commit lên GitHub trandong878857-sudo/hoc-toan-web (main) ==="
  git push origin main
else
  echo "=== [5/5] Bỏ qua git push (--no-push) ==="
fi

echo "Hoàn tất triển khai MathType Equation.DSMT4 trên Debian 13!"
