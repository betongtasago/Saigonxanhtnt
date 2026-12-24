# ---------- Giai đoạn biên dịch Rust ----------
# Vercel dùng bản sao Dockerfile.vercel (cổng 80) — khi sửa file này nhớ sửa cả bản đó.
FROM rust:1-bookworm AS build
WORKDIR /src

COPY . .
RUN cargo build --release

# ---------- Giai đoạn biên dịch zca-js ----------
# zca-js 2.4.0 trên npm (23/11/2026) chưa có hai bản sửa đăng nhập QR ngày
# 24/11 và 27/11/2026 cho Zalo Web hiện tại. Build bản main tại commit
# 7d514b9 rồi chép đè dist vào node_modules ở giai đoạn chạy.
FROM node:22-bookworm-slim AS zca
WORKDIR /zca
ADD https://codeload.github.com/RFS-ADRENO/zca-js/tar.gz/7d514b9c1b761521d5763a391858efe64b291430 /tmp/zca.tar.gz
RUN tar -xzf /tmp/zca.tar.gz --strip-components=1 \
    && npm ci --ignore-scripts \
    && ./node_modules/.bin/tsc -p tsconfig.json

# ---------- Giai đoạn chạy ----------
# Node đứng trước (cổng công khai): trang điều khiển bot /bot + bot Zalo,
# đồng thời chuyển tiếp mọi đường dẫn khác sang máy chủ Rust bên dưới.
FROM node:22-bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=build /src/target/release/tsgtnt /usr/local/bin/tsgtnt
COPY css ./css
COPY assets ./assets
COPY web ./web
COPY vendor ./vendor

# Bot Zalo: cài đúng thư viện zca-js trong bot/package.json
COPY bot/package.json ./bot/package.json
RUN cd bot && npm install --omit=dev --no-audit --no-fund
# Dùng bản zca-js đã build từ commit mới (có sửa đăng nhập QR / zpw_sek)
COPY --from=zca /zca/dist ./bot/node_modules/zca-js/dist
RUN grep -q "cliGenQR" bot/node_modules/zca-js/dist/apis/loginQR.js \
    && grep -q "sp_mtn" bot/node_modules/zca-js/dist/apis/login.js
COPY bot ./bot
# Kiểm tra cú pháp các tệp JavaScript + chạy kiểm tra logic thuần khi build
RUN node --check bot/index.js \
    && node --check bot/zalo-bot.js \
    && node --check bot/gemini.js \
    && node --check bot/report.js \
    && node --check bot/chuyen.js \
    && node --check bot/image.js \
    && node --check bot/config.js \
    && node --check bot/public/app.js \
    && node bot/selftest.js

ENV PORT=8080
ENV BOT_INTERNAL_PORT=8081
EXPOSE 8080
CMD ["node", "bot/index.js"]
