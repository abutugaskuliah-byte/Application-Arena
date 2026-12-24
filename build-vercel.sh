#!/usr/bin/env bash
# Build front-end Rimbun untuk Vercel (toolchain Rust + trunk, lalu trunk build).
set -euo pipefail

if ! command -v cargo >/dev/null 2>&1; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
fi
# shellcheck disable=SC1090
. "$HOME/.cargo/env"

rustup target add wasm32-unknown-unknown

if ! command -v trunk >/dev/null 2>&1; then
  curl -sSL "https://github.com/trunk-rs/trunk/releases/download/v0.22.3/trunk-x86_64-unknown-linux-gnu.tar.gz" \
    | tar -xz -C "$HOME/.cargo/bin"
fi

cd crates/app
trunk build --release
