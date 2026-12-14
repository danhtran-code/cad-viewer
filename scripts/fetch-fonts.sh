#!/usr/bin/env bash
# Tải bộ font CAD (SHX/TTF/WOFF, ~90 MB) từ github.com/mlightcad/cad-data vào public/fonts,
# để app không phụ thuộc CDN và dùng được khi không có mạng. Chỉ tải khi chưa có.
set -euo pipefail

cd "$(dirname "$0")/.."
DEST="public/fonts"
source scripts/fonts-source.sh

if [[ -f "$DEST/fonts.json" && "${1:-}" != "--force" ]]; then
    echo "fonts: đã có ($(find "$DEST" -type f | wc -l) file) — bỏ qua (dùng --force để tải lại)"
    exit 0
fi

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
echo "fonts: tải từ $FONTS_REPO (commit ${FONTS_REPO_COMMIT:0:7}) ..."
export GIT_TERMINAL_PROMPT=0
git init -q "$tmp/cad-data"
git -C "$tmp/cad-data" sparse-checkout set fonts
git -C "$tmp/cad-data" fetch -q --depth 1 --filter=blob:none "$FONTS_REPO" "$FONTS_REPO_COMMIT"
git -C "$tmp/cad-data" checkout -q FETCH_HEAD
rm -rf "$DEST"
mkdir -p "$(dirname "$DEST")"
cp -r "$tmp/cad-data/fonts" "$DEST"
echo "fonts: xong ($(find "$DEST" -type f | wc -l) file, $(du -sh "$DEST" | cut -f1))"
