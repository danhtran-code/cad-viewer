#!/usr/bin/env bash
# Cài CAD-Viewer cho người dùng hiện tại (không cần sudo, không cần Node).
#   - chép app vào ~/.local/share/cad-viewer/www/app
#   - tải bộ font CAD (lần đầu, ~90 MB, cần mạng) và gộp font có sẵn trên máy
#   - máy chủ cục bộ 127.0.0.1:8765 (systemd user service, tự chạy khi đăng nhập)
#   - lệnh ~/.local/bin/cad-viewer, biểu tượng trong menu, mở .dwg/.dxf bằng nhấp đúp
#
# Chạy:  ./install.sh
set -euo pipefail

PKG="$(cd "$(dirname "$0")" && pwd)"
DATA="${XDG_DATA_HOME:-$HOME/.local/share}"
ROOT="$DATA/cad-viewer"
PORT=8765

say() { printf '==> %s\n' "$*"; }
die() { printf 'Lỗi: %s\n' "$*" >&2; exit 1; }

# --- Kiểm tra máy -----------------------------------------------------------
command -v python3 >/dev/null || die "cần python3 (sudo dnf install python3)"
command -v curl >/dev/null || die "cần curl (sudo dnf install curl)"
command -v systemctl >/dev/null || die "cần systemd"
command -v fc-query >/dev/null || die "cần fontconfig (sudo dnf install fontconfig)"
[[ -f "$PKG/app/index.html" ]] || die "gói thiếu thư mục app/ — giải nén lại gói"
BROWSER=""
for b in google-chrome chromium-browser chromium; do
    command -v "$b" >/dev/null && { BROWSER="$b"; break; }
done
[[ -n "$BROWSER" ]] || echo "Lưu ý: chưa có Google Chrome/Chromium — app sẽ mở bằng trình duyệt mặc định." \
    "Nên cài Chromium để có cửa sổ riêng: sudo dnf install chromium"

# --- Môi trường ảo Python của app (máy chủ cục bộ + script phụ trợ) --------------
VENV="$ROOT/venv"
VPY="$VENV/bin/python"
if ! "$VPY" -c 'import sys' 2>/dev/null; then      # chưa có, hoặc hỏng sau khi nâng cấp Python
    say "Tạo môi trường ảo Python: $VENV"
    rm -rf "$VENV"
    mkdir -p "$ROOT"
    python3 -m venv "$VENV" || die "không tạo được môi trường ảo (sudo dnf install python3)"
fi

# --- App ----------------------------------------------------------------------
# Máy chủ cục bộ chỉ phục vụ thư mục www/ (app + liên kết tạm tới bản vẽ đang mở);
# venv/ và hồ sơ trình duyệt riêng (chrome-profile/) nằm ngoài, không truy cập qua web được.
WWW="$ROOT/www"
OLD_APP="$WWW/app"
[[ -d "$OLD_APP" ]] || OLD_APP="$ROOT/app"          # bản cài cũ (trước khi tách www/)

say "Chép app vào $WWW/app"
mkdir -p "$WWW/f"
rm -rf "$WWW/app.new"
cp -r "$PKG/app" "$WWW/app.new"

# Giữ lại font CAD đã tải ở lần cài trước (khỏi tải lại)
if [[ -f "$PKG/tools/cad-fonts/manifest.sha256" && ! -f "$WWW/app.new/fonts/fonts.json" ]]; then
    mkdir -p "$WWW/app.new/fonts"
    if [[ -d "$OLD_APP/fonts" ]]; then
        cp -a "$OLD_APP/fonts/." "$WWW/app.new/fonts/"
        rm -rf "$WWW/app.new/fonts/user" "$WWW/app.new/fonts/fonts.json" "$WWW/app.new/fonts/fonts.base.json"
    fi
fi
rm -rf "$WWW/app"
mv "$WWW/app.new" "$WWW/app"
# Dọn bố cục cũ (app/ và f/ nằm thẳng trong $ROOT)
[[ -f "$ROOT/app/index.html" ]] && rm -rf "$ROOT/app"
[[ -d "$ROOT/f" ]] && rm -rf "$ROOT/f"

# --- Font CAD -----------------------------------------------------------------
FONTS="$WWW/app/fonts"
if [[ -f "$PKG/tools/cad-fonts/manifest.sha256" ]]; then
    BASE_URL="$(cat "$PKG/tools/cad-fonts/source-url")"
    say "Font CAD: kiểm tra / tải từ $BASE_URL"
    cfg="$(mktemp)"
    trap 'rm -f "$cfg"' EXIT
    # File nào chưa có hoặc sai mã kiểm tra thì đưa vào danh sách tải (cấu hình curl)
    "$VPY" -I - "$PKG/tools/cad-fonts/manifest.sha256" "$FONTS" "$BASE_URL" "$cfg" <<'PYEOF'
import hashlib, sys, urllib.parse
from pathlib import Path
manifest, fonts, base, cfg = sys.argv[1], Path(sys.argv[2]), sys.argv[3], sys.argv[4]
def q(s): return s.replace('\\', '\\\\').replace('"', '\\"')
todo = []
for line in Path(manifest).read_text(encoding='utf-8').splitlines():
    digest, _, name = line.partition('  ')
    if not name:
        continue
    f = fonts / name
    try:
        ok = hashlib.sha256(f.read_bytes()).hexdigest() == digest
    except OSError:
        ok = False
    if not ok:
        f.parent.mkdir(parents=True, exist_ok=True)
        todo.append(f'url = "{q(base + "/" + urllib.parse.quote(name))}"\noutput = "{q(str(f))}"\n')
Path(cfg).write_text(''.join(todo), encoding='utf-8')
PYEOF
    n="$(grep -c '^url' "$cfg" || true)"
    if (( n > 0 )); then
        echo "    cần tải $n file…"
        curl -fsSL --retry 3 --parallel --parallel-max 8 --config "$cfg" \
            || die "không tải được font CAD — kiểm tra mạng rồi chạy lại ./install.sh"
        (cd "$FONTS" && sha256sum --quiet -c "$PKG/tools/cad-fonts/manifest.sha256") \
            || die "font tải về không khớp mã kiểm tra — chạy lại ./install.sh"
    else
        echo "    đã đủ font"
    fi
    cp "$PKG/tools/cad-fonts/fonts.json" "$FONTS/fonts.json"
    rm -f "$FONTS/fonts.base.json"
fi

# Font của người dùng: thả vào fonts/ cạnh install.sh (nhận cả .zip). Cất ở $ROOT/fonts, ngoài
# www/, để lần cài sau vẫn còn.
install -Dm644 "$PKG/tools/add-fonts.py" "$ROOT/tools/add-fonts.py"
install -Dm644 "$PKG/tools/sync-fonts.py" "$ROOT/tools/sync-fonts.py"
if [[ -d "$PKG/fonts" ]] && find "$PKG/fonts" -type f ! -name '*.txt' -print -quit | grep -q .; then
    say "Font của bạn (thư mục fonts/)"
    "$VPY" -I "$PKG/tools/add-fonts.py" "$ROOT/fonts" "$PKG/fonts" \
        || echo "    Lưu ý: có font không đọc được, xem thông báo ở trên."
fi

say "Font: gộp font có sẵn trên máy (~/.local/share/fonts, ~/.fonts)"
"$VPY" -I "$PKG/tools/sync-fonts.py" "$FONTS"

# --- Lệnh, máy chủ cục bộ, menu ---------------------------------------------
say "Lệnh cad-viewer"
install -Dm755 "$PKG/bin/cad-viewer" "$HOME/.local/bin/cad-viewer"

say "Máy chủ cục bộ (systemd user, 127.0.0.1:$PORT)"
mkdir -p "$HOME/.config/systemd/user"
cat > "$HOME/.config/systemd/user/cad-viewer.service" <<EOF
[Unit]
Description=Máy chủ cục bộ cho CAD-Viewer (127.0.0.1:$PORT)

[Service]
ExecStart=$VPY -I -m http.server $PORT --bind 127.0.0.1 --directory "$WWW"
Restart=on-failure

[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user enable cad-viewer.service >/dev/null 2>&1
systemctl --user restart cad-viewer.service

say "Biểu tượng và liên kết file .dwg/.dxf"
install -Dm644 "$PKG/share/cad-viewer.svg" "$DATA/icons/hicolor/scalable/apps/cad-viewer.svg"
mkdir -p "$DATA/applications"
cat > "$DATA/applications/cad-viewer.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=CAD-Viewer
GenericName=CAD Viewer
Comment=Xem bản vẽ AutoCAD DWG/DXF (chỉ xem)
Exec=$HOME/.local/bin/cad-viewer %f
Icon=cad-viewer
Terminal=false
Categories=Graphics;Viewer;Engineering;
MimeType=image/vnd.dwg;image/vnd.dxf;
StartupWMClass=cad-viewer
EOF
update-desktop-database "$DATA/applications" 2>/dev/null || true
gtk-update-icon-cache -q -t "$DATA/icons/hicolor" 2>/dev/null || true
xdg-mime default cad-viewer.desktop image/vnd.dwg image/vnd.dxf 2>/dev/null || true

[[ -f "$PKG/VERSION" ]] && install -Dm644 "$PKG/VERSION" "$ROOT/VERSION"
install -Dm755 "$PKG/uninstall.sh" "$ROOT/uninstall.sh"

say "Xong. Mở từ menu 'CAD-Viewer' hoặc nhấp đúp file .dwg/.dxf"
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) echo "    (lệnh: $HOME/.local/bin/cad-viewer)";; esac
