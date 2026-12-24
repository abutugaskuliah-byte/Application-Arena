# =============================================================================
# Rimbun API — build multi-stage (Rust → image kecil)
# Build : docker build -t rimbun-api .
# Run   : docker run --env-file .env -p 8080:8080 rimbun-api
# =============================================================================

# ---- Stage 1: build ----
FROM rust:1.85-slim AS builder
WORKDIR /app

# Cache dependency layer
COPY Cargo.toml rust-toolchain.toml ./
COPY crates/domain/Cargo.toml crates/domain/
COPY crates/db/Cargo.toml crates/db/
COPY crates/realtime/Cargo.toml crates/realtime/
COPY crates/calls/Cargo.toml crates/calls/
COPY crates/api/Cargo.toml crates/api/
COPY crates/app/Cargo.toml crates/app/
RUN mkdir -p crates/domain/src crates/db/src crates/realtime/src \
             crates/calls/src crates/api/src crates/app/src \
    && echo "" > crates/domain/src/lib.rs \
    && echo "" > crates/db/src/lib.rs \
    && echo "" > crates/realtime/src/lib.rs \
    && echo "" > crates/calls/src/lib.rs \
    && echo "" > crates/api/src/lib.rs \
    && echo "fn main() {}" > crates/api/src/main.rs \
    && echo "" > crates/app/src/lib.rs \
    && cargo fetch || true

COPY crates ./crates
COPY migrations ./migrations
RUN cargo build --release -p rimbun-api

# ---- Stage 2: runtime ----
FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -r -u10001 rimbun
WORKDIR /app
COPY --from=builder /app/target/release/rimbun-api /usr/local/bin/rimbun-api
COPY migrations ./migrations
USER rimbun
EXPOSE 8080
ENV PORT=8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
    CMD ["/bin/sh", "-c", "exec 3<>/dev/tcp/127.0.0.1/8080 && printf 'GET /api/health HTTP/1.0\\r\\n\\r\\n' >&3 && grep -q ok <&3"]
ENTRYPOINT ["rimbun-api"]
