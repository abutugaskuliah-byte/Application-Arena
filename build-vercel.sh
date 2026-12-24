#!/usr/bin/env bash
# Build front-end Rimbun untuk Vercel (toolchain Rust + trunk, lalu trunk build).
set -euo pipefail

# Sumber env rustup bila ada (image Vercel kadang sudah punya cargo tanpa env file).
if [ -f "$HOME/.cargo/env" ]; then
  # shellcheck disable=SC1090
  . "$HOME/.cargo/env"
fi
export PATH="$HOME/.cargo/bin:$PATH"

# Pastikan rustup + target wasm tersedia.
if ! command -v rustup >/dev/null 2>&1; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal
  # shellcheck disable=SC1090
  . "$HOME/.cargo/env"
fi
rustup target add wasm32-unknown-unknown

# Trunk: pakai yang sudah ada, atau unduh rilis prabiner.
if ! command -v trunk >/dev/null 2>&1; then
  mkdir -p "$HOME/.cargo/bin"
  tmp="$(mktemp -d)"
  curl -sSL "https://github.com/trunk-rs/trunk/releases/download/v0.22.3/trunk-x86_64-unknown-linux-gnu.tar.gz" \
    -o "$tmp/trunk.tgz"
  tar -xzf "$tmp/trunk.tgz" -C "$tmp"
  find "$tmp" -type f -name trunk -exec cp {} "$HOME/.cargo/bin/" \;
  chmod +x "$HOME/.cargo/bin/trunk"
  rm -rf "$tmp"
fi
export PATH="$HOME/.cargo/bin:$PATH"
trunk --version

cd crates/app
trunk build --release
