# Image chạy app Học Toán Online (bản standalone) trên debian-2.
# Base Bun khớp packageManager (bun@1.4.4). Công cụ host cho các
# privileged handler được cài TRONG image này (server gọi trực tiếp):
#   - poppler-utils: pdftoppm/pdftotext/pdfinfo (rasterizePdf, htmlToPdf)
#   - libreoffice + libreoffice-draw: soffice (svgToPng/svgsToPng, htmlToPdf)
#   - fonts-noto-core / fonts-liberation / fonts-dejavu-core: font tiếng Việt
#   - TeX Live (pdflatex): biên dịch file .tex của đề thành PDF thật
#     (texToPdf) — preamble của app dùng gói vietnam (vntex, mã T5) nên
#     dùng pdflatex; xelatex với preamble này làm mất ký tự tiếng Việt
#     (kiểm chứng 30/11/2026: 72 ký tự thiếu). Gói gọn đủ preamble:
#     latex-base (article, geometry, amsmath, array, calc),
#     latex-recommended, latex-extra (enumitem, tasks), pictures
#     (pgf/tikz), lang-other (vietnam.sty + font vntex), fonts-recommended,
#     lmodern (font T5; chỉ là Recommends nên liệt kê tường minh vì image
#     dùng --no-install-recommends). Không cài texlive-full (~7GB).
# Dữ liệu (app.db, blobs/, server/config/, .media-secret) KHÔNG nằm trong
# image để dùng lâu dài — docker-compose.yml bind-mount từ /srv/hoc-toan
# trên host. Image vẫn chứa bản copy lúc build để chạy thử độc lập.
FROM oven/bun:1.4.4

RUN apt-get update && apt-get install -y --no-install-recommends \
    poppler-utils \
    libreoffice \
    libreoffice-writer \
    libreoffice-draw \
    fonts-noto-core \
    fonts-liberation \
    fonts-dejavu-core \
    texlive-latex-base \
    texlive-latex-recommended \
    texlive-latex-extra \
    texlive-pictures \
    texlive-science \
    texlive-lang-other \
    texlive-fonts-recommended \
    cm-super \
    lmodern \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build:client

EXPOSE 3000
ENV PORT=3000
CMD ["bun", "run", "start"]
