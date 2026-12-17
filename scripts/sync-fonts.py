#!/usr/bin/env python3
"""Gộp font trên máy vào danh mục font của cad-viewer (app/fonts/fonts.json).

- Font của người dùng (mặc định mọi font trong ~/.local/share/fonts, ~/.fonts và
  /usr/share/fonts/msttcore: font Windows/AutoCAD,
  .VnTime, VNI-…) được liên kết (symlink, không chép) vào app/fonts/user/ và thêm vào
  danh mục với tên file + tên họ font làm bí danh. Font người dùng được ưu tiên hơn
  bộ font gốc khi trùng tên (vd. arial.ttf thật thay cho arial.woff thiếu tiếng Việt).
- Font SHX (VNI, TCVN3, VietCAD…) cũng được thêm. Font SHX trùng tên với bộ font gốc thì giữ
  bản gốc (danh mục gốc có sẵn bảng mã). File SHX hỏng bị loại và được báo ra màn hình.
- Font SHX và TTF trùng tên (vntime.shx / VNTIME.TTF): tên trơn thuộc bản SHX như AutoCAD, bản
  TTF mang tên phụ "vntime_ttf". Họ font có dấu chấm đầu (.VnTime) có thêm tên phụ
  "dot_vntime". src/vn-fonts.ts dùng các tên phụ này để chọn đúng font.
- Font Windows hay gặp nhưng không có trên máy (Segoe UI, Cambria…) được ánh xạ sang
  font gần giống có đủ tiếng Việt (Arial/Times thật nếu có, nếu không thì Liberation).

Chạy lại mỗi khi thêm font:  python3 scripts/sync-fonts.py [thư_mục_app_fonts] [thư_mục_font...]
"""
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

HOME = Path.home()
APP_FONTS = Path(sys.argv[1]) if len(sys.argv) > 1 else \
    Path(os.environ.get('XDG_DATA_HOME', HOME / '.local/share')) / 'cad-viewer/app/fonts'
SOURCES = [Path(p) for p in sys.argv[2:]] or [
    APP_FONTS.parents[2] / 'fonts',            # font đi kèm dự án (thư mục fonts/), do install.sh chép
    HOME / '.local/share/fonts', HOME / '.fonts', Path('/usr/share/fonts/msttcore')]
SHX_HEADER = re.compile(rb'AutoCAD-\d+ (shapes|unifont|bigfont) ', re.I)

# Font thay thế khi máy không có font gốc: tên cần có -> danh sách ứng viên (theo thứ tự)
SUBSTITUTES = {
    # Segoe UI (Windows) -> Arial (cùng kiểu sans, đủ tiếng Việt)
    'segoeui':  ['arial', 'liberationsans-regular'],
    'segoeuib': ['arialbd', 'liberationsans-bold'],
    'segoeuii': ['ariali', 'liberationsans-italic'],
    'segoeuiz': ['arialbi', 'liberationsans-bolditalic'],
    'segoe ui': ['arial', 'liberationsans-regular'],
    # Cambria -> Times New Roman
    'cambria':  ['times', 'liberationserif-regular'],
    'cambriab': ['timesbd', 'liberationserif-bold'],
    'cambriai': ['timesi', 'liberationserif-italic'],
    'cambriaz': ['timesbi', 'liberationserif-bolditalic'],
    # Font cơ bản khi người dùng không có bản thật
    'arial':   ['liberationsans-regular'], 'arialbd': ['liberationsans-bold'],
    'ariali':  ['liberationsans-italic'],  'arialbi': ['liberationsans-bolditalic'],
    'times':   ['liberationserif-regular'], 'timesbd': ['liberationserif-bold'],
    'timesi':  ['liberationserif-italic'],  'timesbi': ['liberationserif-bolditalic'],
    'times new roman': ['liberationserif-regular'],
    'tahoma':  ['liberationsans-regular'], 'tahomabd': ['liberationsans-bold'],
    'calibri': ['liberationsans-regular'], 'calibrib': ['liberationsans-bold'],
}
SYSTEM_FALLBACK_DIRS = [Path('/usr/share/fonts/liberation-sans-fonts'),
                        Path('/usr/share/fonts/liberation-serif-fonts')]


def query(path: Path) -> tuple[list[str], bool]:
    """(Tên họ font, có phải kiểu Regular) qua fc-query, vd. (['arial black', 'arial'], True)."""
    try:
        out = subprocess.run(['fc-query', '-f', '%{family}\t%{weight}\t%{slant}\n', str(path)],
                             capture_output=True, text=True, timeout=10).stdout
    except (OSError, subprocess.TimeoutExpired):
        return [], False
    names, regular = [], False
    for line in out.splitlines():
        fam, weight, slant = (line.split('\t') + ['', ''])[:3]
        names += [n.strip().lower() for n in fam.split(',') if n.strip()]
        try:   # Regular: độ đậm 75–100 (book/regular/medium), không nghiêng
            regular = regular or (75 <= float(weight) <= 100 and float(slant or 0) == 0)
        except ValueError:
            pass
    return list(dict.fromkeys(names)), regular


def safe_name(name: str) -> str:
    return re.sub(r'[^a-z0-9._-]+', '_', name.lower())


def main() -> int:
    base_json = APP_FONTS / 'fonts.base.json'
    cur_json = APP_FONTS / 'fonts.json'
    if not base_json.exists():
        if not cur_json.exists():
            print(f'Không thấy {cur_json} — cài app trước', file=sys.stderr)
            return 1
        shutil.copy2(cur_json, base_json)
    base = json.loads(base_json.read_text(encoding='utf-8'))

    user_dir = APP_FONTS / 'user'
    if user_dir.exists():
        shutil.rmtree(user_dir)
    user_dir.mkdir(parents=True)

    # Font SHX: tên trong danh mục gốc -> mục mới. File hỏng (thường toàn byte 0) bị loại.
    base_shx = {Path(e['file']).stem.lower() for e in base if e.get('type') == 'shx'}
    shx: dict[str, dict] = {}
    broken: dict[str, str] = {}

    def add_shx(path: Path) -> None:
        stem = path.stem.lower()
        if stem in base_shx or stem in shx:
            return
        with path.open('rb') as f:
            if not SHX_HEADER.match(f.read(40)):
                broken.setdefault(stem, path.name)
                return
        link = user_dir / safe_name(path.name)
        if link.exists():
            return
        link.symlink_to(path.resolve())
        shx[stem] = {'file': f'user/{link.name}', 'name': [stem], 'type': 'shx'}

    entries: dict[str, dict] = {}          # khóa = tên file (không đuôi), viết thường
    regular_of: dict[str, bool] = {}

    def add_font(path: Path, extra_names=()) -> None:
        stem = path.stem.lower()
        if stem in entries:
            return
        link = user_dir / safe_name(path.name)
        if link.exists():
            return
        link.symlink_to(path.resolve())
        fams, regular = query(path)
        entries[stem] = {'file': f'user/{link.name}',
                         'name': list(dict.fromkeys([stem] + fams + list(extra_names))),
                         'type': 'mesh'}
        regular_of[stem] = regular

    for src in SOURCES:
        if not src.is_dir():
            if len(sys.argv) > 2:      # chỉ báo khi người dùng tự chỉ định thư mục
                print(f'(bỏ qua, không có thư mục) {src}')
            continue
        for p in sorted(src.rglob('*')):
            if p.suffix.lower() in ('.ttf', '.otf') and p.is_file():   # .ttc chưa hỗ trợ
                add_font(p)
            elif p.suffix.lower() == '.shx' and p.is_file():
                add_shx(p)
    broken = {stem: name for stem, name in broken.items() if stem not in shx}
    n_user = len(entries)

    # Liberation: font dự phòng có đủ tiếng Việt khi thiếu bản Windows thật
    for d in SYSTEM_FALLBACK_DIRS:
        if d.is_dir():
            for p in sorted(d.glob('*.ttf')):
                add_font(p)

    # File SHX hỏng: dùng font tốt có cùng tên, chỉ khác dấu - và _ (vn_abc → vn-abc)
    mapped = []
    plain = {re.sub(r'[-_]', '', stem): stem for stem in shx}
    for stem in list(broken):
        twin = plain.get(re.sub(r'[-_]', '', stem))
        if twin:
            shx[twin]['name'].append(stem)
            mapped.append(f'{broken.pop(stem)} (file hỏng) → {Path(shx[twin]["file"]).name}')

    # Mỗi tên chỉ thuộc một font (trùng tên thì font nạp sau thắng — sai, vd. Arial Black
    # cũng khai họ "Arial"). Ưu tiên: đúng tên file > kiểu Regular của họ đó. Tên họ chỉ
    # có ở kiểu phụ (Semilight Italic…) thì bỏ để dùng font thay thế. Tên font SHX
    # (txt, simplex, vntime…) giữ cho bản SHX, không để bản TTF cùng tên chiếm.
    shx_stems = base_shx | {n for e in shx.values() for n in e['name']}
    owner: dict[str, str] = {}
    best: dict[str, tuple] = {}
    holders: dict[str, list[str]] = {}
    for stem, e in entries.items():
        for n in e['name']:
            holders.setdefault(n, []).append(stem)
    for n, stems in holders.items():
        for stem in stems:
            rank = 0 if n == stem else 1 if regular_of[stem] else 2 if len(stems) == 1 else None
            if rank is None or n in shx_stems:
                continue
            if n not in best or (rank, len(stem)) < best[n]:
                best[n], owner[n] = (rank, len(stem)), stem
    for stem, e in entries.items():
        e['name'] = [n for n in e['name'] if owner.get(n) == stem]
        if stem in shx_stems:
            e['name'].append(f'{stem}_ttf')
            # thư viện nhớ font theo tên file, nên file cũng phải khác tên bản SHX
            old = APP_FONTS / e['file']
            new = old.with_name(f'{old.stem}_ttf{old.suffix}')
            old.rename(new)
            e['file'] = f'user/{new.name}'
        e['name'] += [f'dot_{n[1:]}' for n in e['name'] if n.startswith('.')]

    # Ánh xạ font thiếu -> font thay thế (thêm bí danh vào font thay thế)
    all_names = {n for e in entries.values() for n in e['name']}
    for want, candidates in SUBSTITUTES.items():
        if want in shx_stems:              # tên trơn là của font SHX (vd. times.shx)
            want += '_ttf'
        if want in all_names:
            continue
        for cand in candidates:
            if cand in entries:
                entries[cand]['name'].append(want)
                all_names.add(want)
                mapped.append(f'{want} → {Path(entries[cand]["file"]).name}')
                break

    all_names |= {n for e in shx.values() for n in e['name']}

    # Bỏ khỏi bộ font gốc các mục trùng tên với font người dùng (font người dùng thắng)
    kept = []
    for e in base:
        stem = Path(e['file']).stem.lower()
        if stem in all_names:
            continue
        e = dict(e, name=[n for n in e.get('name', []) if n.lower() not in all_names])
        if e['name']:
            kept.append(e)

    merged = kept + list(shx.values()) + list(entries.values())
    cur_json.write_text(json.dumps(merged, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'fonts: {len(kept)} font gốc + {n_user} font TTF/OTF + {len(shx)} font SHX của người dùng '
          f'+ {len(entries) - n_user} font Liberation → {cur_json}')
    for m in mapped:
        print(f'  thay thế: {m}')
    if broken:
        print(f'  bỏ qua {len(broken)} file SHX hỏng, không có bản thay: {", ".join(sorted(broken.values()))}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
