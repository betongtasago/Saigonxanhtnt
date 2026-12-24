# ---------- Giai đoạn biên dịch Rust ----------
FROM rust:1-bookworm AS build
WORKDIR /src

COPY . .
RUN cargo build --release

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
COPY bot ./bot
# Kiểm tra cú pháp các tệp JavaScript + chạy kiểm tra logic thuần khi build
RUN node --check bot/index.js \
    && node --check bot/zalo-bot.js \
    && node --check bot/gemini.js \
    && node --check bot/report.js \
    && node --check bot/image.js \
    && node --check bot/config.js \
    && node --check bot/public/app.js \
    && node bot/selftest.js

ENV PORT=8080
ENV BOT_INTERNAL_PORT=8081
EXPOSE 8080
CMD ["node", "bot/index.js"]
