# Dockerfile — hoc-toan-app (Hợp đồng Bảo mật v9.9)
# - Hạ quyền xuống non-root USER 10001:10001 (0 chạy bằng root!)
# - Tách biên dịch tài liệu không tin cậy sang doc-worker (Dockerfile.doc-worker);
#   ép biến môi trường LaTeX an toàn tuyệt đối openin_any=p, openout_any=p.
FROM oven/bun:1.4.4

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    fonts-noto-core \
    fonts-liberation \
    fonts-dejavu-core \
    poppler-utils \
    libreoffice \
    libreoffice-writer \
    libreoffice-draw \
    texlive-latex-base \
    texlive-latex-recommended \
    texlive-latex-extra \
    texlive-pictures \
    texlive-science \
    texlive-lang-other \
    texlive-fonts-recommended \
    cm-super \
    lmodern \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd -g 10001 hghd \
  && useradd -u 10001 -g 10001 -m -s /usr/sbin/nologin hghd

WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY --chown=10001:10001 . .
RUN bun run build:client \
  && chown -R 10001:10001 /app/client/dist /app/client/public \
  && chmod -R a+rX /app/client/dist /app/client/public

ENV PORT=3000 \
    openin_any=p \
    openout_any=p \
    HGHD_SECRETS_DIR=/run/hghd-secrets \
    HGHD_APPROVER_PUBKEYS_PATH=/etc/hghd/approver_pubkeys.json

USER 10001:10001
EXPOSE 3000
CMD ["bun", "run", "start"]
