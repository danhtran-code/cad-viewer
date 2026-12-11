/**
 * Cho phép mục trong fonts.json mang địa chỉ đầy đủ (https://…).
 *
 * Bộ nạp font của thư viện luôn ghép "thư mục font + tên file". Bản web (GitHub Pages) để
 * bộ font CAD ở kho gốc github.com/mlightcad/cad-data thay vì chép lên trang, nên với
 * mục có địa chỉ đầy đủ thì dùng nguyên địa chỉ đó. Bản cài trên máy không bị ảnh hưởng
 * (mọi mục đều là đường dẫn tương đối).
 */
import { FontManager } from '@mlightcad/mtext-renderer'

interface FontInfoLike { file: string; url: string }
interface LoaderProto {
  fetchAvailableFonts?: (this: unknown, ...args: unknown[]) => Promise<FontInfoLike[]>
  __cadViewerRemotePatched?: boolean
}

const ABSOLUTE = /^https?:\/\//i

export function installRemoteFontUrls(): void {
  const loader = (FontManager.instance as unknown as { fontLoader?: object }).fontLoader
  if (!loader) return
  const proto = Object.getPrototypeOf(loader) as LoaderProto
  const original = proto.fetchAvailableFonts
  if (typeof original !== 'function' || proto.__cadViewerRemotePatched) return
  proto.__cadViewerRemotePatched = true
  proto.fetchAvailableFonts = async function (this: unknown, ...args: unknown[]) {
    const fonts = await original.apply(this, args)
    for (const f of fonts ?? []) {
      if (f && ABSOLUTE.test(f.file)) f.url = f.file
    }
    return fonts
  }
}
