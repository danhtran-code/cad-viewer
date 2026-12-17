# CAD-Viewer — Xem bản vẽ AutoCAD (DWG/DXF)

Web app chạy cục bộ để **xem** bản vẽ `.dwg` / `.dxf` (không chỉnh sửa). Bản vẽ được đọc ngay
trong trình duyệt bằng LibreDWG (WebAssembly), **không tải lên mạng**.

Dựng trên [`@mlightcad/cad-simple-viewer`](https://github.com/mlightcad/cad-viewer) (MIT)
và `@mlightcad/libredwg-converter` (GPL-3.0, bộ đọc DWG).

## Dùng ngay trên web

Mở **https://danhtran-code.github.io/cad-viewer/** rồi kéo thả file `.dwg`/`.dxf` vào. Không cần cài đặt. Bản vẽ được đọc ngay trong trình duyệt và không tải lên
máy chủ nào.

Bản web dùng font Liberation (giấy phép OFL, có đủ tiếng Việt) thay cho Arial / Segoe UI /
Times New Roman, còn bộ font CAD (SHX) tải từ kho gốc
[mlightcad/cad-data](https://github.com/mlightcad/cad-data). Muốn chữ giống hệt AutoCAD
(dùng font Windows có sẵn trên máy) thì cài bản cục bộ ở dưới.

Trang web tự cập nhật mỗi khi đẩy code lên nhánh `main` (`.github/workflows/pages.yml`
chạy `npm run build:web`).

## Tải bản cài đặt cho Linux

Vào **[Releases](https://github.com/danhtran-code/cad-viewer/releases/latest)**, tải một trong hai gói:

| Gói | Dung lượng | Ghi chú |
|---|---|---|
| `CAD-Viewer-<phiên bản>-linux.tar.gz` | ~4 MB | tải font CAD khi cài (cần mạng) |
| `CAD-Viewer-<phiên bản>-linux-offline.tar.gz` | ~75 MB | kèm sẵn font CAD, cài không cần mạng |

```bash
tar xf CAD-Viewer-*-linux*.tar.gz
cd CAD-Viewer-*/
./install.sh              # không cần sudo
```

Yêu cầu: Linux có systemd (Fedora, Ubuntu…), Python 3, Google Chrome hoặc Chromium.

## Thêm font của bạn (bản cài trên máy)

App đọc được font CAD (`.shx`) và font Windows (`.ttf`, `.otf`), kể cả font tiếng Việt kiểu cũ:
VNI, .VnTime (TCVN3/ABC), bigfont VietCAD (VNS, ROMANSVN, VCAD…). Gói tải về không kèm các font
này vì lý do bản quyền; hãy dùng font bạn đang có, ví dụ thư mục `Fonts` của AutoCAD hoặc
`C:\Windows\Fonts`.

- **Khi cài app:** chép font vào thư mục `fonts/` cạnh `install.sh` (để nguyên `.zip` cũng được),
  rồi chạy `./install.sh`.
- **App đã cài rồi:** chạy lệnh sau, rồi đóng và mở lại app.

  ```bash
  cad-viewer --add-fonts ~/Downloads/Fonts      # thư mục, file font hoặc file .zip
  ```

Font được cất ở `~/.local/share/cad-viewer/fonts` và giữ lại khi cập nhật app. Đừng chép thẳng vào
`~/.local/share/cad-viewer/www`, chỗ đó bị xóa mỗi lần cài. Bản web chưa hỗ trợ thêm font.

Khi cài từ mã nguồn, thư mục `fonts/` nằm ở gốc dự án; thư mục này không được đưa lên GitHub.
Phần xử lý font Việt kiểu cũ nằm ở `src/vn-fonts.ts`.

## Cài đặt từ mã nguồn (Fedora/Linux)

```bash
./scripts/install.sh      # không cần sudo; cần Node.js và uv
```

Script sẽ:
- build app và chép vào `~/.local/share/cad-viewer/www/app` (máy chủ cục bộ chỉ phục vụ `www/`)
- tạo môi trường ảo Python riêng cho app: `~/.local/share/cad-viewer/venv`. Máy chủ cục bộ và các script phụ trợ đều chạy bằng môi trường này, không dùng Python hệ thống
- chạy máy chủ cục bộ `http://127.0.0.1:8765` (systemd user service `cad-viewer`, tự chạy khi đăng nhập; chỉ máy này truy cập được)
- cài lệnh `cad-viewer`, biểu tượng **CAD-Viewer** trong menu
- đặt app làm mặc định khi **nhấp đúp** file `.dwg` / `.dxf` trong Files

Sau khi sửa code, chạy lại `./scripts/install.sh` để cập nhật.

## Sử dụng

- Menu ứng dụng → **CAD-Viewer**, rồi bấm **Mở bản vẽ…** hoặc kéo thả file vào
- Hoặc nhấp đúp file `.dwg` / `.dxf` trong Files, hoặc `cad-viewer duong/dan/ban-ve.dwg`
- Lăn chuột: phóng to/thu nhỏ · kéo chuột giữa: di chuyển · thanh công cụ bên phải: layer, đo, tìm chữ…

## Phát triển

Script Python của dự án (ví dụ `scripts/web-fonts.py`) chạy trong môi trường ảo `.venv` của dự án, do `uv` quản lý theo `pyproject.toml`: `uv run python -I scripts/...`. Các script này chỉ dùng thư viện chuẩn.

```bash
npm install
npm run dev      # http://127.0.0.1:5173
npm run build    # ra dist/
```

## Đóng gói để chia sẻ (Fedora/Linux)

```bash
npm run package                       # build/CAD-Viewer-<phiên bản>-linux.tar.gz (~4 MB)
./scripts/package.sh --with-fonts     # build/CAD-Viewer-<phiên bản>-linux-offline.tar.gz (~75 MB)
```

**Phát hành lên GitHub:** tăng `"version"` trong `package.json`, đẩy code lên, rồi trên GitHub
vào **Releases → Draft a new release**, đặt tag `v<phiên bản>` (ví dụ `v1.0.1`) và bấm
**Publish release**. Workflow `.github/workflows/release.yml` tự build hai gói trên và gắn vào
Release (vài phút). Tag phải khớp phiên bản trong `package.json`, nếu không workflow báo lỗi.

Người nhận giải nén rồi chạy `./install.sh` (không cần sudo, không cần Node). Xem
`scripts/pkg/README.txt`, file này được chép vào gói thành `README.txt`.
- Gói nhẹ: bộ font CAD được tải khi cài từ `github.com/mlightcad/cad-data` (ghim theo commit,
  có kiểm tra sha256). jsDelivr không dùng được vì kho font vượt giới hạn 50 MB của họ.
- Không kèm font Windows của máy này; app dùng font có sẵn trên máy người nhận.
- Kèm `LICENSES.txt` (gom tự động từ các thư viện) và mã nguồn (`source/`) theo yêu cầu GPL-3.0.
- `scripts/install.sh` (cài trên máy phát triển) và gói chia sẻ dùng chung bộ cài
  `scripts/pkg/install.sh`.

## Gỡ cài đặt

```bash
~/.local/share/cad-viewer/uninstall.sh
```

## Giới hạn

- Font chữ: bộ SHX/TTF mẫu nằm sẵn trong app (không cần mạng). `install.sh` còn chạy
  `scripts/sync-fonts.py` để thêm font trên máy (`~/.local/share/fonts/windows`: Arial,
  Times, .VnTime, VNI…) vào danh mục. Font Windows không có trên máy được thay bằng font gần giống:
  Segoe UI → Arial, Cambria → Times New Roman. Cài thêm font thì chạy lại `./scripts/install.sh`.
- File DXF được sửa nhẹ trong bộ nhớ khi mở (file gốc không đổi) để tránh lỗi hiển thị DIM
  của thư viện: đối tượng ở layer 0 trong khối DIM lấy layer của DIM; MTEXT xoay được ghi
  rõ hướng chữ. Xem `src/dxf-fix.ts`.
- Chữ một dòng canh Top/Middle được canh theo chiều cao chữ như AutoCAD (thư viện gốc canh
  theo khung bao thực tế nên dòng có dấu và không dấu bị lệch nhau). Xem `src/text-align-fix.ts`.
- File SHX hỏng (toàn byte 0) bị bỏ qua; `sync-fonts.py` in danh sách khi cài.
- Chữ được hiện theo đúng font ghi trong bản vẽ. Nếu chữ gõ bằng bảng mã khác với font đó (ví dụ
  chữ TCVN3 nhưng kiểu chữ dùng font VNI) thì vẫn sai, giống như trong AutoCAD.
- Font .ttc chưa được hỗ trợ. Bản vẽ dùng font không có trên máy sẽ hiển thị bằng Arial.
- LibreDWG đọc tốt đa số bản vẽ 2D; một số đối tượng đặc biệt (3D solid, proxy object của plugin) có thể không hiển thị.
