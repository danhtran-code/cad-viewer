/**
 * Hỗ trợ font CAD tiếng Việt kiểu cũ (VNI, TCVN3/ABC, VietCAD…), gồm 5 phần:
 *
 * 1. Chữ có mã 0x80–0x9F. Font SHX cũ đánh số theo byte (0–255), còn bản vẽ sau khi đọc là
 *    Unicode: byte 0x93 thành “ (U+201C). Tra theo Unicode thì không thấy chữ → đổi ngược
 *    về byte theo bảng mã Windows-1252. Font TTF kiểu Symbol cũng tra thêm theo byte.
 * 2. Bigfont Việt (VN, VNS, ROMANSVN, VCAD…): chữ có dấu gõ kiểu "a/s" → á, trong đó "/s"
 *    là một nét của bigfont (mã 0x2F73). Thư viện tra từng ký tự nên không ghép được →
 *    thay cặp đó bằng một ký tự dùng riêng (PUA) trước khi vẽ, rồi đổi lại thành mã bigfont.
 * 3. Font SHX và TTF trùng tên (vntime.shx / VNTIME.TTF): thư viện bỏ đuôi file nên lẫn nhau.
 *    sync-fonts.py đặt tên phụ "vntime_ttf" cho bản TTF; ở đây chọn đúng bản theo đuôi.
 * 4. Tên font bắt đầu bằng dấu chấm (.VnTime): thư viện tưởng là đuôi file và cắt mất →
 *    dùng tên phụ "dot_vntime".
 * 5. Bề rộng chữ SHX: theo định dạng SHX là vị trí bút khi kết thúc nét. Thư viện lại ước
 *    lượng theo khung bao, nên dấu tiếng Việt (bút quay về chỗ cũ) bị chừa khoảng trống
 *    ("kế t cấ u") và chữ romans/simplex hẹp hơn AutoCAD.
 *
 * Chỉ ảnh hưởng lúc vẽ; nội dung chữ trong bản vẽ giữ nguyên.
 */
import { AcDbTextStyleTableRecord } from '@mlightcad/data-model'
import { FontFactory, FontManager } from '@mlightcad/mtext-renderer'
import { AcTrMTextRenderer } from '@mlightcad/three-renderer'

/** Ký tự Unicode → byte 0x80–0x9F của Windows-1252 */
const CP1252_BYTE = new Map<string, number>()
for (let b = 0x80; b <= 0x9f; b++) {
  const ch = new TextDecoder('windows-1252').decode(new Uint8Array([b]))
  if (ch.charCodeAt(0) > 0xff) CP1252_BYTE.set(ch, b)
}

/** Ký tự dẫn của bigfont Việt; thứ tự quyết định vùng PUA U+E000 + 256·i */
const LEADS = ['/', '?', '\\', '`', '|', '~']
const PUA = 0xe000
const PUA_END = PUA + LEADS.length * 256

interface ShapeGeometry {
  lastPoint?: { x: number; y: number }
  polylines: unknown[][]
  bbox: { minX: number; maxX: number }
}
interface TextShape { width: number; shape: ShapeGeometry }
interface ShxLike {
  type: 'shx'
  encoding?: string
  data: {
    header: { fontType: string }
    content: {
      data: Record<number, Uint8Array>
      baseUp: number
      baseDown: number
      height: number
      width: number
    }
  }
  font: {
    hasChar(code: number): boolean
    getCharShape(code: number, size: number): ShapeGeometry | undefined
  }
  getCode(ch: string): number
  getCodeShape(code: number, size: number): TextShape | undefined
}
interface MeshLike {
  type: 'mesh'
  opentypeFont?: { charToGlyphIndex(ch: string): number | null }
  opentypeLookupChar(ch: string): string
}

// ---- 1. Tra chữ theo byte ----

const byteEncoded = new WeakMap<object, boolean>()

/** Font đánh số theo byte và có nhiều chữ ở vùng 0xA0–0xFF (không áp dụng cho romans, txt…) */
function isByteEncoded(font: ShxLike): boolean {
  let yes = byteEncoded.get(font)
  if (yes === undefined) {
    let n = 0
    for (let c = 0xa0; c <= 0xff; c++) if (c in font.data.content.data) n++
    yes = n >= 20
    byteEncoded.set(font, yes)
  }
  return yes
}

const patched = new WeakSet<object>()

function patchShx(font: ShxLike): void {
  const proto = Object.getPrototypeOf(font) as ShxLike
  if (patched.has(proto) || typeof proto.getCode !== 'function') return
  patched.add(proto)
  const original = proto.getCode
  proto.getCode = function (this: ShxLike, ch: string) {
    const u = ch.charCodeAt(0)
    if (u >= PUA && u < PUA_END && this.data.header.fontType === 'bigfont') {
      const code = (LEADS[(u - PUA) >> 8].charCodeAt(0) << 8) | (u & 0xff)
      if (this.font.hasChar(code)) return code
    }
    const code = original.call(this, ch)
    const byte = CP1252_BYTE.get(ch)
    if (byte !== undefined && !this.encoding && !this.font.hasChar(code)
      && this.font.hasChar(byte) && isByteEncoded(this)) return byte
    return code
  }

  const getCodeShape = proto.getCodeShape
  const adjusted = new WeakSet<object>()
  proto.getCodeShape = function (this: ShxLike, code: number, size: number) {
    const shape = getCodeShape.call(this, code, size)
    if (!shape || this.encoding || adjusted.has(shape)) return shape
    adjusted.add(shape)
    const advance = penAdvance(this.font.getCharShape(code, size), size)
    if (advance !== undefined) {
      shape.width = advance
      if (shape.shape.lastPoint) shape.shape.lastPoint.x = advance
    }
    return shape
  }
}

/** Bigfont có byte 0 thừa trước tên (VCAD.SHX): thư viện đọc sai chiều cao chữ → đọc lại */
function fixBigfontMetrics(font: ShxLike): void {
  const { header, content } = font.data
  const info = content.data[0]
  if (header.fontType !== 'bigfont' || !info || info[0] !== 0) return
  const start = info.findIndex(b => b !== 0)
  const end = start < 0 ? -1 : info.indexOf(0, start)
  if (end < 0 || !(info[end + 1] > 0) || end + 2 >= info.length) return
  content.baseUp = info[end + 1]
  content.baseDown = info[end + 2]
  content.height = content.width = content.baseUp + content.baseDown
}

/** Bề rộng theo vị trí bút cuối nét; undefined = font không ghi rõ, để thư viện ước lượng */
function penAdvance(raw: ShapeGeometry | undefined, size: number): number | undefined {
  const x = raw?.lastPoint?.x
  if (!raw || x === undefined || !raw.polylines.some(p => p.length >= 2)) return undefined
  if (x > size * 1e-4) return x
  // Bút quay về gốc: là dấu nếu nét nằm bên trái gốc (đè lên chữ đứng trước)
  return raw.bbox.minX < 0 && raw.bbox.minX + raw.bbox.maxX < 0 ? 0 : undefined
}

function patchMesh(font: MeshLike): void {
  const proto = Object.getPrototypeOf(font) as MeshLike
  if (patched.has(proto) || typeof proto.opentypeLookupChar !== 'function') return
  patched.add(proto)
  const original = proto.opentypeLookupChar
  proto.opentypeLookupChar = function (this: MeshLike, ch: string) {
    const found = original.call(this, ch)
    const ot = this.opentypeFont
    if (!ot || ch.length !== 1 || (ot.charToGlyphIndex(found) ?? 0) > 0) return found
    const u = ch.charCodeAt(0)
    const byte = u >= 0x80 && u <= 0xff ? u : CP1252_BYTE.get(ch)
    if (byte === undefined) return found
    for (const c of [0xf000 + byte, byte]) {
      const s = String.fromCharCode(c)
      if ((ot.charToGlyphIndex(s) ?? 0) > 0) return s
    }
    return found
  }
}

// ---- 2. Ghép cặp ký tự của bigfont Việt ----

function fontKey(name: string | undefined): string {
  return (name ?? '').trim().replace(/\.shx$/i, '').toLowerCase()
}

/** Các cặp "ký tự dẫn + ký tự" mà bigfont có (rỗng nếu không phải bigfont kiểu này) */
const pairCache = new WeakMap<object, Set<number>>()
function pairsOf(bigFont: string): Set<number> | undefined {
  if (!bigFont) return undefined
  const font = FontManager.instance.getFontByName(bigFont, false) as unknown as ShxLike | undefined
  if (font?.type !== 'shx' || font.data.header.fontType !== 'bigfont' || font.encoding) return undefined
  let set = pairCache.get(font)
  if (!set) {
    set = new Set()
    for (const k of Object.keys(font.data.content.data)) {
      const c = Number(k)
      if (c > 0xff && LEADS.includes(String.fromCharCode(c >> 8))) set.add(c)
    }
    pairCache.set(font, set)
  }
  return set.size ? set : undefined
}

function pua(lead: string, ch: string, pairs: Set<number>): string | undefined {
  const i = LEADS.indexOf(lead)
  const t = ch.charCodeAt(0)
  if (i < 0 || !(t <= 0xff) || !pairs.has((lead.charCodeAt(0) << 8) | t)) return undefined
  return String.fromCharCode(PUA + i * 256 + t)
}

/** Mã định dạng MTEXT: \U+XXXX, \fArial|b0; \S1/2; \A1; … hoặc \ + một ký tự */
const MTEXT_CODE = /\\(?:U\+[0-9a-f]{4}|M\+[0-9a-f]{5}|[ACFHQSTWp][^;\\{}]*;|f[^;{}]*;|.)/iy

/** Chuẩn bị chuỗi để vẽ: ghép cặp bigfont, đổi tên font trong mã \f…; */
export function prepareText(text: string, bigFont: string, singleLine: boolean): string {
  let pairs = pairsOf(bigFont)
  if (singleLine) {
    if (!pairs) return text
    let out = ''
    for (let i = 0; i < text.length; i++) {
      const p = i + 1 < text.length ? pua(text[i], text[i + 1], pairs) : undefined
      out += p ?? text[i]
      if (p) i++
    }
    return out
  }

  let out = ''
  const stack: (Set<number> | undefined)[] = []
  for (let i = 0; i < text.length;) {
    const ch = text[i]
    if (ch === '\\') {
      MTEXT_CODE.lastIndex = i
      let code = MTEXT_CODE.exec(text)?.[0] ?? ch
      i += code.length
      if (/^\\f[^;]/i.test(code)) {
        const big = /^\\F[^,;|]*,([^;|]*)/i.exec(code)
        if (big) pairs = pairsOf(fontKey(big[1]))
        code = code.replace(/^(\\f)([^|;,]+)/i, (_, f: string, name: string) => f + catalogName(name, f === '\\f'))
      }
      out += code
      continue
    }
    if (ch === '{') stack.push(pairs)
    else if (ch === '}' && stack.length) pairs = stack.pop()
    if (pairs && i + 1 < text.length) {
      const escaped = text[i + 1] === '\\' && '{}\\'.includes(text[i + 2] ?? ' ')
      const next = escaped ? text[i + 2] : text[i + 1]
      const p = !escaped && '\\{}'.includes(next) ? undefined : pua(ch, next, pairs)
      if (p) {
        out += p
        i += escaped ? 3 : 2
        continue
      }
    }
    out += ch
    i++
  }
  return out
}

// ---- 3, 4. Tên font ----

let aliases: Set<string> | undefined

/** Đọc danh mục font (một lần) để biết font nào có tên phụ. Gọi trước khi mở bản vẽ. */
export async function loadFontAliases(): Promise<void> {
  if (aliases) return
  const found = new Set<string>()
  try {
    const list = (await (await fetch('./fonts/fonts.json', { cache: 'no-cache' })).json()) as { name?: string[] }[]
    for (const e of list) for (const n of e.name ?? []) if (/^dot_|_ttf$/i.test(n)) found.add(n.toLowerCase())
    aliases = found
  } catch (err) {
    console.warn('[cad-viewer] không đọc được danh mục font', err)
  }
}

/** Tên dùng để tra danh mục. `trueType`: biết chắc là font TTF dù tên không có đuôi. */
function catalogName(name: string, trueType = false): string {
  const bare = name.trim().split(/[\\/]/).pop()!.replace(/\.(shx|ttf|otf|ttc|woff2?)$/i, '')
  if (bare.startsWith('.')) {
    const dot = `dot_${bare.slice(1)}`
    if (aliases?.has(dot.toLowerCase())) return dot
  }
  if ((trueType || /\.(ttf|otf|ttc)$/i.test(name.trim())) && aliases?.has(`${bare}_ttf`.toLowerCase())) return `${bare}_ttf`
  return bare
}

// ---- Cài đặt ----

interface TextData { text: string; width?: number }
interface StyleData { bigFont?: string }
interface RendererProto {
  asyncRenderMText(this: unknown, data: TextData, style: StyleData, ...rest: unknown[]): Promise<unknown>
  syncRenderMText(this: unknown, data: TextData, style: StyleData, ...rest: unknown[]): unknown
}

let installed = false

export function installVietnameseFonts(): void {
  if (installed) return
  installed = true

  const factory = FontFactory.instance
  const createFont = factory.createFont.bind(factory)
  factory.createFont = data => {
    const font = createFont(data)
    if (font.type === 'shx') {
      fixBigfontMetrics(font as unknown as ShxLike)
      patchShx(font as unknown as ShxLike)
    } else patchMesh(font as unknown as MeshLike)
    return font
  }

  const styleProto = AcDbTextStyleTableRecord.prototype as unknown as {
    getFileNameWithoutExtension(path: string): string
  }
  styleProto.getFileNameWithoutExtension = path => catalogName(path)

  const prepare = (data: TextData, style: StyleData): TextData => {
    // TEXT/ATTRIB được đưa sang bộ vẽ với bề rộng vô hạn; MTEXT thì có bề rộng thật
    const text = prepareText(data.text ?? '', fontKey(style.bigFont), data.width === Infinity)
    return text === data.text ? data : { ...data, text }
  }
  const proto = AcTrMTextRenderer.prototype as unknown as RendererProto
  const { asyncRenderMText, syncRenderMText } = proto
  proto.asyncRenderMText = async function (data, style, ...rest) {
    // Phải nạp bigfont trước thì mới biết nó có những cặp ký tự nào
    const inline = [...(data.text ?? '').matchAll(/\\F[^,;|]*,([^;|]*)/gi)].map(m => fontKey(m[1]))
    const big = [fontKey(style.bigFont), ...inline].filter(Boolean)
    // Chữ Unicode mà font của kiểu chữ không có sẽ vẽ bằng Arial: chờ Arial nạp xong, nếu
    // không chữ đó thành dấu "?" vĩnh viễn
    if (/[^\x00-\x7f]|\\U\+/i.test(data.text ?? '')) big.push('arial')
    if (big.length) await FontManager.instance.requestFonts(big)
    return asyncRenderMText.call(this, prepare(data, style), style, ...rest)
  }
  proto.syncRenderMText = function (data, style, ...rest) {
    return syncRenderMText.call(this, prepare(data, style), style, ...rest)
  }
}
