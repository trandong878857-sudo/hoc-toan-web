#!/usr/bin/env bash
# ==============================================================================
# Bộ cài đặt tự động MathType 6.9d (Equation.DSMT4 + MTEF v5) & LibreOffice
# dành cho máy chủ Debian 13 (Trixie / Bookworm) của hệ thống Học Gì Học Đi.
#
# Cách chạy trên máy chủ Debian 13 (quyền root/sudo):
#   sudo bash scripts/install-mathtype-debian13.sh
#
# Hoặc chỉ định sẵn thư mục chứa 23 font .ttf / gói Mathtype 6.9d.rar:
#   sudo bash scripts/install-mathtype-debian13.sh --fonts-dir ./mathtype-fonts
#   sudo bash scripts/install-mathtype-debian13.sh --archive "./Mathtype 6.9d.rar"
#
# Chế độ không cần quyền root (cài font vào ~/.local/share/fonts/mathtype):
#   bash scripts/install-mathtype-debian13.sh --user --no-apt --fonts-dir ./mathtype-fonts
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

USER_MODE=0
NO_APT=0
FONTS_SRC_DIR=""
ARCHIVE_PATH=""
GDRIVE_FILE_ID="15vGrluEEQT2RO-Eze4FJRMi7UeVcU5tO"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --user)
      USER_MODE=1
      shift
      ;;
    --no-apt)
      NO_APT=1
      shift
      ;;
    --fonts-dir)
      FONTS_SRC_DIR="${2:-}"
      shift 2
      ;;
    --archive)
      ARCHIVE_PATH="${2:-}"
      shift 2
      ;;
    *)
      echo "Tham số không rõ: $1" >&2
      exit 1
      ;;
  esac
done

if [[ "${EUID:-$(id -u)}" -ne 0 && "${USER_MODE}" -eq 0 ]]; then
  echo "[!] Vui lòng chạy với sudo (sudo bash $0) hoặc thêm cờ --user để cài trong tài khoản hiện tại." >&2
  exit 1
fi

echo "=== [1/5] Kiểm tra & cài đặt LibreOffice Writer/Math + công cụ giải nén trên Debian 13 ==="
if [[ "${NO_APT}" -eq 0 && "${USER_MODE}" -eq 0 ]]; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y --no-install-recommends \
    libreoffice-writer-nogui \
    libreoffice-math-nogui \
    fontconfig \
    fonts-liberation2 \
    libarchive-tools \
    p7zip-full \
    poppler-utils \
    curl \
    ca-certificates \
    unzip || \
  apt-get install -y --no-install-recommends \
    libreoffice-writer \
    libreoffice-math \
    fontconfig \
    fonts-liberation2 \
    libarchive-tools \
    p7zip-full \
    poppler-utils \
    curl \
    ca-certificates \
    unzip
else
  echo " -> Bỏ qua apt-get (--no-apt / --user). Dùng LibreOffice sẵn có: $(soffice --version 2>/dev/null || echo 'chưa tìm thấy soffice')"
fi

echo "=== [2/5] Chuẩn bị bộ 23 font chữ gốc của MathType 6.9d (MT Extra, Euclid, Symbol Tiger...) ==="
WORK_TMP="$(mktemp -d /tmp/mathtype-install-XXXXXX)"
trap 'rm -rf "${WORK_TMP}"' EXIT

STAGE_FONTS="${WORK_TMP}/fonts"
mkdir -p "${STAGE_FONTS}"

# Tự động nhận diện thư mục mathtype-fonts đi kèm gói đóng gói nếu chưa truyền --fonts-dir
if [[ -z "${FONTS_SRC_DIR}" && -d "${SCRIPT_DIR}/mathtype-fonts" ]]; then
  FONTS_SRC_DIR="${SCRIPT_DIR}/mathtype-fonts"
elif [[ -z "${FONTS_SRC_DIR}" && -d "${REPO_DIR}/mathtype-fonts" ]]; then
  FONTS_SRC_DIR="${REPO_DIR}/mathtype-fonts"
fi

if [[ -n "${FONTS_SRC_DIR}" && -d "${FONTS_SRC_DIR}" ]]; then
  echo " -> Chép trực tiếp các tệp .ttf từ: ${FONTS_SRC_DIR}"
  find "${FONTS_SRC_DIR}" -maxdepth 2 -type f -iname "*.ttf" -exec cp -f {} "${STAGE_FONTS}/" \;
else
  RAR_TARGET="${ARCHIVE_PATH}"
  if [[ -z "${RAR_TARGET}" || ! -f "${RAR_TARGET}" ]]; then
    RAR_TARGET="${WORK_TMP}/Mathtype_6.9d.rar"
    echo " -> Tải gói MathType 6.9d từ Google Drive (ID: ${GDRIVE_FILE_ID})..."
    curl -fsSL -A "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)" \
      "https://drive.usercontent.google.com/download?id=${GDRIVE_FILE_ID}&export=download&confirm=t" \
      -o "${RAR_TARGET}"
  fi
  echo " -> Giải nén tệp font .ttf từ gói ${RAR_TARGET}..."
  UNPACK_RAR="${WORK_TMP}/rar_out"
  mkdir -p "${UNPACK_RAR}"
  if command -v bsdtar >/dev/null 2>&1; then
    bsdtar -xf "${RAR_TARGET}" -C "${UNPACK_RAR}"
  elif command -v unar >/dev/null 2>&1; then
    unar -q -o "${UNPACK_RAR}" "${RAR_TARGET}"
  else
    7z x -y -o"${UNPACK_RAR}" "${RAR_TARGET}" >/dev/null
  fi
  # Tìm bộ cài bên trong và chỉ trích xuất duy nhất các tệp font *.ttf (không chạm tệp thực thi)
  find "${UNPACK_RAR}" -type f -iname "*.ttf" -exec cp -f {} "${STAGE_FONTS}/" \;
  if [[ "$(find "${STAGE_FONTS}" -maxdepth 1 -iname "*.ttf" | wc -l)" -lt 5 ]]; then
    INNER_INSTALLER="$(find "${UNPACK_RAR}" -type f -size +5M | head -n 1 || true)"
    if [[ -n "${INNER_INSTALLER}" ]]; then
      7z e -y -o"${STAGE_FONTS}" "${INNER_INSTALLER}" "*.ttf" -r >/dev/null
    fi
  fi
fi

TTF_COUNT="$(find "${STAGE_FONTS}" -maxdepth 1 -type f -iname "*.ttf" | wc -l | tr -d ' ')"
if [[ "${TTF_COUNT}" -lt 8 ]]; then
  echo "[!] Lỗi: chỉ tìm thấy ${TTF_COUNT} tệp .ttf. Hãy truyền --fonts-dir hoặc --archive hợp lệ." >&2
  exit 2
fi

if [[ "${USER_MODE}" -eq 1 ]]; then
  DEST_FONT_DIR="${HOME}/.local/share/fonts/mathtype"
  FONTCONF_DIR="${HOME}/.config/fontconfig/conf.d"
  BIN_LINK_DIR="${HOME}/.local/bin"
else
  DEST_FONT_DIR="/usr/local/share/fonts/mathtype"
  FONTCONF_DIR="/etc/fonts/conf.d"
  BIN_LINK_DIR="/usr/local/bin"
fi

mkdir -p "${DEST_FONT_DIR}" "${FONTCONF_DIR}" "${BIN_LINK_DIR}"
cp -f "${STAGE_FONTS}"/*.ttf "${DEST_FONT_DIR}/"
chmod 644 "${DEST_FONT_DIR}"/*.ttf
echo " -> Đã cài ${TTF_COUNT} font MathType 6.9d vào ${DEST_FONT_DIR}"

echo "=== [3/5] Cấu hình ánh xạ Fontconfig (Symbol -> Symbol Tiger, MT Extra) cho LibreOffice ==="
cat > "${FONTCONF_DIR}/65-mathtype.conf" <<'XML'
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
  <!-- Ánh xạ chính xác các bảng mã ký hiệu toán của MathType 6.9d/7.x trên Linux/LibreOffice -->
  <alias binding="same">
    <family>Symbol</family>
    <prefer>
      <family>Symbol Tiger</family>
      <family>Euclid Symbol</family>
    </prefer>
  </alias>
  <alias binding="same">
    <family>MT Extra</family>
    <prefer>
      <family>MT Extra</family>
      <family>Mt Extra Tiger</family>
    </prefer>
  </alias>
  <alias binding="same">
    <family>Times New Roman</family>
    <prefer>
      <family>Liberation Serif</family>
    </prefer>
  </alias>
</fontconfig>
XML

fc-cache -f "${DEST_FONT_DIR}"
echo " -> Đã nạp cache font thành công."

echo "=== [4/5] Tạo lệnh toàn cục mathtype-docx ==="
BUN_BIN="$(command -v bun || true)"
if [[ -z "${BUN_BIN}" && -x "${HOME}/.bun/bin/bun" ]]; then
  BUN_BIN="${HOME}/.bun/bin/bun"
fi

if [[ -f "${REPO_DIR}/scripts/mathtype-cli.ts" && -n "${BUN_BIN}" ]]; then
  cat > "${BIN_LINK_DIR}/mathtype-docx" <<WRAP
#!/usr/bin/env bash
exec "${BUN_BIN}" "${REPO_DIR}/scripts/mathtype-cli.ts" "\$@"
WRAP
  chmod +x "${BIN_LINK_DIR}/mathtype-docx"
  echo " -> Đã gắn lệnh: ${BIN_LINK_DIR}/mathtype-docx"

  echo "=== [5/5] Chạy kiểm định tự động (OLE2 Equation.DSMT4 + MTEF v5 + WMF + LibreOffice PDF) ==="
  "${BIN_LINK_DIR}/mathtype-docx" selftest
else
  echo "=== [5/5] Đã cài xong bộ font MathType & LibreOffice (chạy 'bun run mathtype selftest' trong thư mục web để kiểm tra) ==="
fi

echo "Hoàn tất cài đặt MathType trên Debian 13!"
