#!/usr/bin/env python3
"""Chép font của người dùng (.shx .ttf .otf, kể cả trong .zip) vào thư mục font của CAD-Viewer.

Chạy:  python3 add-fonts.py <thư mục đích> <file hoặc thư mục>...
Font trùng tên thì bản mới thay bản cũ. Font đã thêm từ trước được giữ lại.
"""
import shutil
import sys
import zipfile
from pathlib import Path, PurePosixPath

FONT_EXT = {'.shx', '.ttf', '.otf'}


def main() -> int:
    dest = Path(sys.argv[1])
    dest.mkdir(parents=True, exist_ok=True)
    added: set[str] = set()
    ttc: set[str] = set()
    errors = 0

    def put(name: str, stream) -> None:
        # Chỉ lấy tên file, nên đường dẫn lạ trong .zip không ghi được ra ngoài thư mục đích
        with (dest / name.lower()).open('wb') as out:
            shutil.copyfileobj(stream, out)
        added.add(name.lower())

    def wanted(name: str) -> bool:
        if name.startswith('._'):           # file phụ của macOS
            return False
        if name.lower().endswith('.ttc'):
            ttc.add(name)
        return Path(name).suffix.lower() in FONT_EXT

    for src in map(Path, sys.argv[2:]):
        if not src.exists():
            print(f'    không tìm thấy: {src}', file=sys.stderr)
            errors += 1
            continue
        files = sorted(p for p in src.rglob('*') if p.is_file()) if src.is_dir() else [src]
        for p in files:
            try:
                if p.suffix.lower() == '.zip':
                    with zipfile.ZipFile(p) as z:
                        for info in z.infolist():
                            name = PurePosixPath(info.filename.replace('\\', '/')).name
                            if not info.is_dir() and wanted(name):
                                with z.open(info) as f:
                                    put(name, f)
                elif wanted(p.name):
                    with p.open('rb') as f:
                        put(p.name, f)
            except (OSError, RuntimeError, NotImplementedError, zipfile.BadZipFile) as e:
                print(f'    không đọc được {p.name}: {e}', file=sys.stderr)
                errors += 1

    print(f'    đã thêm {len(added)} font vào {dest}')
    if ttc:
        print(f'    bỏ qua {len(ttc)} file .ttc (chưa hỗ trợ)')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
