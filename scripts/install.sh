#!/usr/bin/env bash
# Build và cài CAD-Viewer lên máy này (dành cho người phát triển; người dùng khác cài từ gói
# do scripts/package.sh tạo ra). Dùng chung bộ cài scripts/pkg/install.sh với gói chia sẻ.
set -euo pipefail

cd "$(dirname "$0")/.."

echo "==> Build"
[[ -d node_modules ]] || npm ci
npm run build

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE"/{bin,share,tools}
cp -r dist "$STAGE/app"                       # kèm sẵn font CAD, khỏi tải
install -m755 scripts/pkg/install.sh scripts/pkg/uninstall.sh "$STAGE/"
install -m755 scripts/cad-viewer "$STAGE/bin/cad-viewer"
install -m644 scripts/cad-viewer.svg "$STAGE/share/cad-viewer.svg"
install -m644 scripts/sync-fonts.py "$STAGE/tools/sync-fonts.py"
printf 'CAD-Viewer %s (dev %s)\n' "$(node -p "require('./package.json').version")" "$(date +%F)" \
    > "$STAGE/VERSION"

"$STAGE/install.sh"
