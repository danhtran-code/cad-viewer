#!/usr/bin/env bash
# Gỡ CAD-Viewer khỏi người dùng hiện tại. Không đụng tới bản vẽ hay font của bạn.
set -euo pipefail

DATA="${XDG_DATA_HOME:-$HOME/.local/share}"
ROOT="$DATA/cad-viewer"

systemctl --user disable --now cad-viewer.service 2>/dev/null || true
rm -f "$HOME/.config/systemd/user/cad-viewer.service"
systemctl --user daemon-reload 2>/dev/null || true

rm -f "$HOME/.local/bin/cad-viewer"
rm -f "$DATA/applications/cad-viewer.desktop"
rm -f "$DATA/icons/hicolor/scalable/apps/cad-viewer.svg"
update-desktop-database "$DATA/applications" 2>/dev/null || true
gtk-update-icon-cache -q -t "$DATA/icons/hicolor" 2>/dev/null || true

# Thư mục app: chỉ gồm app, font CAD đã tải, liên kết tạm và hồ sơ trình duyệt riêng
if [[ -d "$ROOT" && ( -f "$ROOT/www/app/index.html" || -f "$ROOT/app/index.html" ) ]]; then
    rm -rf -- "$ROOT"
fi

echo "Đã gỡ CAD-Viewer."
