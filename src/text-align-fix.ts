/**
 * Canh dọc chữ một dòng (TEXT/ATTRIB) giống AutoCAD.
 *
 * Thư viện canh Top/Middle theo khung bao thực tế của các chữ đã vẽ. Dòng có dấu tiếng
 * Việt (Ữ, Ố…) cao hơn dòng không dấu nên các dòng cùng kiểu canh bị lệch nhau, dòng
 * không dấu bị đẩy lên chồng vào dòng trên.
 *
 * AutoCAD thì canh theo chiều cao chữ (cap height = chiều cao TEXT), không phụ thuộc
 * nội dung: Top nghĩa là đường chân chữ nằm dưới điểm canh đúng 1 chiều cao chữ, Middle
 * là 1/2 chiều cao. Bản vá này đổi điểm canh Top/Middle thành điểm trên đường chân chữ
 * (Baseline) theo đúng quy tắc đó, trước khi đưa cho bộ vẽ chữ.
 */
import { AcDbText } from '@mlightcad/data-model'

// Giá trị AcGiMTextAttachmentPoint
const TOP = [1, 2, 3]          // TopLeft, TopCenter, TopRight
const MIDDLE = [4, 5, 6]       // MiddleLeft, MiddleCenter, MiddleRight
const BASELINE = [10, 11, 12]  // BaselineLeft, BaselineCenter, BaselineRight

interface Presentation {
  height: number
  position: { x: number; y: number; z: number; clone?: () => Presentation['position'] }
  rotation: number
  attachmentPoint: number
}

let installed = false

export function installTextAlignFix(): void {
  if (installed) return
  installed = true
  const proto = AcDbText.prototype as unknown as {
    resolveAnnotativePresentation: (this: unknown) => Presentation
  }
  const original = proto.resolveAnnotativePresentation
  if (typeof original !== 'function') return

  proto.resolveAnnotativePresentation = function (this: unknown) {
    const p = original.call(this)
    const ap = p.attachmentPoint
    let k = 0
    let col = -1
    if ((col = TOP.indexOf(ap)) >= 0) k = 1
    else if ((col = MIDDLE.indexOf(ap)) >= 0) k = 0.5
    if (!k || !(p.height > 0) || !p.position) return p

    // Dịch điểm canh xuống đường chân chữ, theo hướng vuông góc với hướng chữ
    const r = p.rotation || 0
    const d = k * p.height
    const pos = typeof p.position.clone === 'function' ? p.position.clone() : { ...p.position }
    pos.x += d * Math.sin(r)
    pos.y -= d * Math.cos(r)
    return { ...p, position: pos, attachmentPoint: BASELINE[col] }
  }
}
