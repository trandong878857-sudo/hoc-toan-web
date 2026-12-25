#!/usr/bin/env bash
# hghd-kms-unseal.sh — Khôi phục khóa RAM tmpfs sau khi máy chủ debian-2 Reboot (Hợp đồng v9.9 Điều 5)
# Tuyệt đối 0 lưu khóa rõ trên ổ cứng: dựng /run/hghd-secrets (tmpfs, 0700, uid=10001),
# nạp gói khóa từ KMS hoặc từ stdin mã hóa `age` rồi đánh thức hoc-toan-app từ 503 SEALED -> READY.
set -euo pipefail

SECRETS_DIR="/run/hghd-secrets"
APP_UID="${HGHD_APP_UID:-10001}"
APP_GID="${HGHD_APP_GID:-10001}"

mkdir -p "${SECRETS_DIR}"
if ! mountpoint -q "${SECRETS_DIR}" 2>/dev/null; then
  mount -t tmpfs -o "size=16m,mode=0700,uid=${APP_UID},gid=${APP_GID},nosuid,nodev,noexec" tmpfs "${SECRETS_DIR}"
fi
chmod 0700 "${SECRETS_DIR}"
chown "${APP_UID}:${APP_GID}" "${SECRETS_DIR}"

# Xóa bỏ vĩnh viễn file .media-secret cũ nằm trên đĩa SSD nếu còn sót
rm -f /srv/hoc-toan/.media-secret /app/.media-secret 2>/dev/null || true

if [[ "${1:-}" == "--from-age-stdin" ]]; then
  echo "[unseal] Giải mã gói khóa KEY-06..KEY-14 trực tiếp từ stdin vào RAM tmpfs (0 byte chạm đĩa)..."
  tar -xz -C "${SECRETS_DIR}"
else
  : "${HGHD_KMS_UNSEAL_URL:?Hãy đặt HGHD_KMS_UNSEAL_URL hoặc truyền --from-age-stdin}"
  curl -fsSL --cert "${HGHD_HOST_MTLS_CERT}" --key "${HGHD_HOST_MTLS_KEY}" \
    "${HGHD_KMS_UNSEAL_URL}" | tar -xz -C "${SECRETS_DIR}"
fi

# Chặn cứng nếu gói nạp lỡ chứa KEY-01 (K_MASTER_KEK) hoặc KEY-02 PRIV
if [[ -f "${SECRETS_DIR}/key01_master_kek" || -f "${SECRETS_DIR}/key02_backup_age_priv" ]]; then
  rm -rf "${SECRETS_DIR:?}"/*
  echo "[FATAL] Phát hiện KEY-01 hoặc KEY-02 PRIV trong gói host — hủy Unseal theo Điều 5!" >&2
  exit 1
fi

chmod 0400 "${SECRETS_DIR}"/*
chown "${APP_UID}:${APP_GID}" "${SECRETS_DIR}"/*
echo "[unseal] Đã nạp đủ khóa vào RAM tmpfs ${SECRETS_DIR} (0400). Trạng thái máy chủ: READY."
