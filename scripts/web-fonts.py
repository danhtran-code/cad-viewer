#!/usr/bin/env python3
"""Tạo danh mục font (fonts.json) cho bản web của CAD-Viewer (GitHub Pages).

- Bộ font CAD (SHX/TTF) không chép lên trang web mà tải thẳng từ kho gốc
  github.com/mlightcad/cad-data (ghim theo commit): mục font mang địa chỉ đầy đủ.
- Kèm bộ Liberation Sans/Serif (giấy phép OFL, có đủ tiếng Việt) thay cho font Windows mà
  người xem trên web không có: Arial, Segoe UI, Tahoma, Calibri → Liberation Sans;
  Times New Roman, Cambria → Liberation Serif.

Chạy:  python3 scripts/web-fonts.py <fonts.json của cad-data> <url gốc font cad-data> <thư mục ra>
"""
import json
import shutil
import sys
from pathlib import Path

SRC_JSON, REMOTE_BASE, OUT = Path(sys.argv[1]), sys.argv[2].rstrip('/') + '/', Path(sys.argv[3])
LIB_DIR = Path(__file__).resolve().parent.parent / 'web' / 'fonts' / 'liberation'

LIBERATION = {
    'LiberationSans-Regular.ttf': ['liberation sans', 'arial', 'segoeui', 'segoe ui', 'tahoma',
                                   'calibri', 'verdana', 'helvetica'],
    'LiberationSans-Bold.ttf': ['arialbd', 'segoeuib', 'tahomabd', 'calibrib', 'verdanab'],
    'LiberationSans-Italic.ttf': ['ariali', 'segoeuii', 'calibrii', 'verdanai'],
    'LiberationSans-BoldItalic.ttf': ['arialbi', 'segoeuiz', 'calibriz', 'verdanaz'],
    'LiberationSerif-Regular.ttf': ['liberation serif', 'times', 'times new roman', 'cambria'],
    'LiberationSerif-Bold.ttf': ['timesbd', 'cambriab'],
    'LiberationSerif-Italic.ttf': ['timesi', 'cambriai'],
    'LiberationSerif-BoldItalic.ttf': ['timesbi', 'cambriaz'],
}


def main() -> int:
    base = json.loads(SRC_JSON.read_text(encoding='utf-8'))
    ours = {n for names in LIBERATION.values() for n in names}

    entries = []
    for e in base:
        names = [n for n in e.get('name', []) if n.lower() not in ours]
        if Path(e['file']).stem.lower() in ours or not names:
            continue
        entries.append(dict(e, name=names, file=REMOTE_BASE + e['file']))

    (OUT / 'liberation').mkdir(parents=True, exist_ok=True)
    for f, names in LIBERATION.items():
        shutil.copy2(LIB_DIR / f, OUT / 'liberation' / f)
        stem = Path(f).stem.lower()
        entries.append({'file': f'liberation/{f}', 'name': [stem] + names, 'type': 'mesh'})
    shutil.copy2(LIB_DIR / 'LICENSE', OUT / 'liberation' / 'LICENSE')

    (OUT / 'fonts.json').write_text(json.dumps(entries, ensure_ascii=False), encoding='utf-8')
    print(f'web fonts: {len(entries) - len(LIBERATION)} font CAD (tải từ {REMOTE_BASE}) '
          f'+ {len(LIBERATION)} font Liberation')
    return 0


if __name__ == '__main__':
    sys.exit(main())
