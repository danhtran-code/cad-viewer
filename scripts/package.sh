#!/usr/bin/env bash
# Đóng gói CAD-Viewer để chia sẻ:  build/CAD-Viewer-<phiên bản>-linux.tar.gz
#
#   ./scripts/package.sh              gói nhẹ (~15 MB): font CAD tải khi cài (cần mạng)
#   ./scripts/package.sh --with-fonts gói kèm sẵn font CAD (~100 MB, cài không cần mạng)
#
# Gói gồm: app đã build, script cài/gỡ, hướng dẫn, giấy phép và mã nguồn (source/).
# Không kèm font Windows của máy này.
set -euo pipefail

cd "$(dirname "$0")/.."
PROJECT="$PWD"
WITH_FONTS=0
[[ "${1:-}" == "--with-fonts" ]] && WITH_FONTS=1

# Nguồn tải font CAD khi cài (đã ghim theo commit, kèm mã kiểm tra sha256)
source scripts/fonts-source.sh

VERSION="$(node -p "require('./package.json').version")"
NAME="CAD-Viewer-${VERSION}-linux"
(( WITH_FONTS )) && NAME="${NAME}-offline"
OUT="$PROJECT/build"
STAGE="$OUT/$NAME"

echo "==> Build"
[[ -d node_modules ]] || npm ci
npm run build

echo "==> Dựng gói $NAME"
rm -rf "$STAGE"
mkdir -p "$STAGE"/{bin,share,tools,fonts}
cp -r dist "$STAGE/app"
if (( ! WITH_FONTS )); then
    mkdir -p "$STAGE/tools/cad-fonts"
    # bỏ font khỏi app, chỉ giữ danh mục + mã kiểm tra để cài đặt tự tải
    (cd public/fonts && find . -type f ! -name fonts.json -printf '%P\0' | sort -z \
        | xargs -0 sha256sum) > "$STAGE/tools/cad-fonts/manifest.sha256"
    cp public/fonts/fonts.json "$STAGE/tools/cad-fonts/fonts.json"
    printf '%s\n' "$FONTS_URL" > "$STAGE/tools/cad-fonts/source-url"
    rm -rf "$STAGE/app/fonts"
fi

install -m755 scripts/pkg/install.sh scripts/pkg/uninstall.sh "$STAGE/"
install -m644 scripts/pkg/README.txt "$STAGE/README.txt"
install -m755 scripts/cad-viewer "$STAGE/bin/cad-viewer"
install -m644 scripts/cad-viewer.svg "$STAGE/share/cad-viewer.svg"
install -m644 scripts/sync-fonts.py "$STAGE/tools/sync-fonts.py"
install -m644 scripts/add-fonts.py "$STAGE/tools/add-fonts.py"
install -m644 scripts/pkg/fonts/CHEP-FONT-VAO-DAY.txt "$STAGE/fonts/"
printf 'CAD-Viewer %s (%s)\n' "$VERSION" "$(date +%F)" > "$STAGE/VERSION"

echo "==> Giấy phép"
{
    echo "CAD-Viewer ${VERSION}"
    echo
    echo "CAD-Viewer dùng các thư viện mã nguồn mở bên dưới. Phần đọc file DWG (LibreDWG,"
    echo "qua @mlightcad/libredwg-converter và @mlightcad/libredwg-web) theo giấy phép"
    echo "GNU GPL phiên bản 3, nên toàn bộ CAD-Viewer được phát hành theo GPL-3.0."
    echo "Mã nguồn đầy đủ của CAD-Viewer nằm trong thư mục source/ của gói này; mã nguồn"
    echo "của từng thư viện có tại https://www.npmjs.com/package/<tên thư viện>"
    echo "và https://github.com/mlightcad. LibreDWG: https://www.gnu.org/software/libredwg/"
    echo
    echo "Bộ font CAD (SHX/TTF) lấy từ https://github.com/mlightcad/cad-data"
    echo "(commit ${FONTS_REPO_COMMIT}); kho này không ghi giấy phép cụ thể."
    echo
    echo "=========================================================================="
    npm ls --all --omit=dev --parseable 2>/dev/null | tail -n +2 | sort -u | while read -r dir; do
        name="$(node -p "require('$dir/package.json').name")"
        ver="$(node -p "require('$dir/package.json').version")"
        lic="$(node -p "require('$dir/package.json').license || 'không ghi'")"
        echo
        echo "--- $name $ver — $lic"
        f="$(ls "$dir" | grep -i -m1 -E '^(licen[cs]e|copying)' || true)"
        [[ -n "$f" ]] && { echo; cat "$dir/$f"; }
    done
} > "$STAGE/LICENSES.txt"

echo "==> Mã nguồn (source/)"
mkdir -p "$STAGE/source"
cp -r index.html package.json package-lock.json tsconfig.json vite.config.ts README.md src scripts \
    "$STAGE/source/"
rm -rf "$STAGE/source/scripts/__pycache__"

echo "==> Nén"
tar -C "$OUT" --owner=0 --group=0 -czf "$OUT/$NAME.tar.gz" "$NAME"
(cd "$OUT" && sha256sum "$NAME.tar.gz" > "$NAME.tar.gz.sha256")
echo "==> Xong: $OUT/$NAME.tar.gz ($(du -h "$OUT/$NAME.tar.gz" | cut -f1))"
