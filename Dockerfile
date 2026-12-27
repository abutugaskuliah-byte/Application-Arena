# ---------- tahap 1: build frontend ----------
FROM node:22-alpine AS frontend
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install --no-audit --no-fund
COPY frontend/ ./
COPY backend/app/static_frontend/ /build/backend/app/static_frontend/
RUN node build.mjs

# ---------- tahap 2: runtime ----------
FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    DATA_DIR=/data \
    APP_ENV=production \
    PORT=8000

# Dependensi sistem seminimal mungkin. Pillow wheel sudah membawa libjpeg/zlib,
# jadi tidak perlu paket build tambahan.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./backend/
COPY tools/ ./tools/
COPY --from=frontend /build/backend/app/static_frontend/ ./backend/app/static_frontend/

# Jalankan tanpa root.
RUN useradd --create-home --uid 10001 lensastrip \
    && mkdir -p /data \
    && chown -R lensastrip:lensastrip /data /app
USER lensastrip

VOLUME ["/data"]
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8000/api/health || exit 1

CMD ["sh", "-c", "python -m uvicorn app.main:app --app-dir /app/backend --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
