#!/usr/bin/env bash
# Build Vercel demo: ambil source dari commit yang sudah di-push, build frontend,
# lalu letakkan seluruh backend di dalam folder fungsi api/ (satu-satunya folder
# yang pasti ikut dipaketkan oleh runtime Python Vercel).
set -euo pipefail

SHA="${LENSASTRIP_SHA:-245356e47ef04fdf6a4b3a0843a839c0f4999a14}"
SRC=/tmp/lensastrip-src
rm -rf "$SRC"
mkdir -p "$SRC"

curl -fsSL "https://codeload.github.com/abutugaskuliah-byte/Application-Arena/tar.gz/${SHA}" \
  | tar -xz -C "$SRC" --strip-components=1

cd "$SRC/frontend"
npm ci --no-audit --no-fund
node build.mjs

cd - >/dev/null
rm -rf api/app
mkdir -p api/app
cp -R "$SRC/backend/app/." api/app/
echo "Vercel demo siap: $(du -sh api/app | cut -f1)"
