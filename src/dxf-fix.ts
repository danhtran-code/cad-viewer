/**
 * Sửa một số điểm trong file DXF (dạng chữ) trước khi đưa cho thư viện vẽ, để khắc phục
 * lỗi hiển thị kích thước (DIM) của thư viện:
 *
 * 1. Trong khối ẩn của DIM (*D…), đối tượng nằm ở layer "0" phải lấy layer của chính DIM
 *    (quy tắc AutoCAD). Thư viện không vẽ các đối tượng này → mất đường kích thước và
 *    đường gióng, chỉ còn mũi tên và chữ.
 * 2. MTEXT chỉ có góc xoay (mã 50) mà không có vector hướng (mã 11): thư viện mặc định
 *    hướng ngang và bỏ qua góc xoay → chữ của DIM đứng bị nằm ngang, chồng lên nhau.
 *    Ghi thêm vector hướng tương ứng với góc xoay.
 *
 * Chỉ sửa trong bộ nhớ, không đụng tới file gốc. Byte được giữ nguyên (đọc theo latin1
 * từng byte) nên không ảnh hưởng mã hóa chữ (UTF-8 hay ANSI).
 */

const MAX_SIZE = 200 * 1024 * 1024

function bytesToString(bytes: Uint8Array): string {
  let s = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK) as unknown as number[])
  }
  return s
}

function stringToBytes(s: string): Uint8Array {
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

export interface DxfFixResult {
  content: ArrayBuffer
  dimLayerFixes: number
  mtextDirFixes: number
}

export function fixDxf(buffer: ArrayBuffer): DxfFixResult {
  const none = { content: buffer, dimLayerFixes: 0, mtextDirFixes: 0 }
  const bytes = new Uint8Array(buffer)
  if (bytes.length > MAX_SIZE) return none
  const text = bytesToString(bytes)
  if (text.startsWith('AutoCAD Binary DXF')) return none

  const lines = text.split('\n')
  const n = lines.length - (lines.length % 2)
  const code = (i: number) => lines[i].trim()
  const val = (i: number) => lines[i].replace(/\r$/, '').trim()
  const eol = text.includes('\r\n') ? '\r' : ''

  // Lượt 1: khối của mỗi DIMENSION -> layer của DIMENSION
  const dimLayer = new Map<string, string>()
  for (let i = 0; i < n; i += 2) {
    if (code(i) !== '0' || val(i + 1) !== 'DIMENSION') continue
    let block = '', layer = ''
    for (let j = i + 2; j < n && code(j) !== '0'; j += 2) {
      if (code(j) === '2' && !block) block = val(j + 1)
      else if (code(j) === '8' && !layer) layer = val(j + 1)
    }
    if (block && layer && layer !== '0' && !dimLayer.has(block)) dimLayer.set(block, layer)
  }

  // Lượt 2: sửa layer trong khối DIM và hướng MTEXT
  let dimLayerFixes = 0, mtextDirFixes = 0
  const inserts = new Map<number, string>()   // chèn sau dòng giá trị có chỉ số này
  let blockLayer: string | null = null         // layer DIM của khối đang duyệt
  for (let i = 0; i < n; i += 2) {
    if (code(i) !== '0') continue
    const type = val(i + 1)
    if (type === 'BLOCK') {
      blockLayer = null
      for (let j = i + 2; j < n && code(j) !== '0'; j += 2) {
        if (code(j) === '2') { blockLayer = dimLayer.get(val(j + 1)) ?? null; break }
      }
      continue
    }
    if (type === 'ENDBLK' || type === 'ENDSEC') { blockLayer = null; continue }

    let rot: number | null = null, rotLine = -1, hasDir = false
    for (let j = i + 2; j < n && code(j) !== '0'; j += 2) {
      const c = code(j)
      if (blockLayer && c === '8' && val(j + 1) === '0') {
        lines[j + 1] = lines[j + 1].replace('0', blockLayer)
        dimLayerFixes++
      }
      if (type === 'MTEXT') {
        if (c === '11') hasDir = true
        else if (c === '50' && rot === null) { rot = parseFloat(val(j + 1)); rotLine = j + 1 }
      }
    }
    if (type === 'MTEXT' && rot !== null && Number.isFinite(rot) && rot !== 0 && !hasDir) {
      // Thư viện hiểu mã 50 của MTEXT theo độ (giống AutoCAD/ezdxf khi ghi file)
      const a = (rot * Math.PI) / 180
      const fmt = (x: number) => (Math.abs(x) < 1e-12 ? 0 : x).toString()
      inserts.set(rotLine, [' 11', fmt(Math.cos(a)), ' 21', fmt(Math.sin(a)), ' 31', '0']
        .map((s) => s + eol).join('\n'))
      mtextDirFixes++
    }
  }

  if (!dimLayerFixes && !mtextDirFixes) return none
  const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    out.push(lines[i])
    const extra = inserts.get(i)
    if (extra) out.push(extra)
  }
  const fixed = stringToBytes(out.join('\n'))
  return {
    content: fixed.buffer.slice(fixed.byteOffset, fixed.byteOffset + fixed.byteLength) as ArrayBuffer,
    dimLayerFixes,
    mtextDirFixes
  }
}
