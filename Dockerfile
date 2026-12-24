# ---------- Giai đoạn biên dịch ----------
FROM rust:1-bookworm AS build
WORKDIR /src

COPY . .
RUN cargo build --release

# ---------- Giai đoạn chạy ----------
FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=build /src/target/release/tsgtnt /usr/local/bin/tsgtnt
COPY css ./css
COPY assets ./assets
COPY web ./web
COPY vendor ./vendor

ENV PORT=8080
EXPOSE 8080
CMD ["tsgtnt"]
