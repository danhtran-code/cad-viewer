#!/usr/bin/env bash
# Build bản web của CAD-Viewer (cho GitHub Pages) ra thư mục dist-web/.
# Font CAD tải từ kho gốc mlightcad/cad-data (ghim commit); kèm font Liberation (OFL).
set -euo pipefail

cd "$(dirname "$0")/.."
source scripts/fonts-source.sh
REMOTE="$FONTS_URL"
OUT=dist-web

node scripts/copy-workers.mjs
npx tsc --noEmit
npx vite build --outDir "$OUT" --emptyOutDir

# Không phát hành bộ font cục bộ (nếu có trong public/fonts) — dùng danh mục web
rm -rf "$OUT/fonts"
mkdir -p "$OUT/fonts"
tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT
curl -fsSL --retry 3 -o "$tmp" "$REMOTE/fonts.json"
# Python trong môi trường ảo của dự án (uv tự tạo .venv theo pyproject.toml)
uv run --quiet --project . python -I scripts/web-fonts.py "$tmp" "$REMOTE" "$OUT/fonts"
touch "$OUT/.nojekyll"
echo "Xong: $OUT/ ($(du -sh "$OUT" | cut -f1))"
