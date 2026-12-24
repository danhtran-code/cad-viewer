import './style.css'
import {
  AcApDocManager,
  AcApSettingManager,
  AcEdOpenMode,
  LIBREDWG_PARSER_WORKER_FILE,
  MTEXT_RENDERER_WORKER_FILE
} from '@mlightcad/cad-simple-viewer'
import {
  AcDbDatabaseConverterManager,
  AcDbFileType,
  acdbHostApplicationServices
} from '@mlightcad/data-model'
import { AcDbLibreDwgConverter } from '@mlightcad/libredwg-converter'
import { FontManager } from '@mlightcad/mtext-renderer'
import { AcTrMTextRenderer } from '@mlightcad/three-renderer'
import { fixDxf } from './dxf-fix'
import { installTextAlignFix } from './text-align-fix'
import { installRemoteFontUrls } from './remote-fonts'
import { installVietnameseFonts, loadFontAliases } from './vn-fonts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

const container = $<HTMLDivElement>('cad-container')
const viewerPane = $<HTMLElement>('viewer-pane')
const fileInput = $<HTMLInputElement>('file-input')
const fileNameEl = $<HTMLDivElement>('file-name')
const statusEl = $<HTMLDivElement>('status')
const welcome = $<HTMLDivElement>('welcome')
const dropOverlay = $<HTMLDivElement>('drop-overlay')

const SUPPORTED = /\.(dwg|dxf)$/i

function setStatus(text: string, isError = false) {
  statusEl.textContent = text
  statusEl.classList.toggle('error', isError)
}

// ---- Khởi tạo trình xem (chỉ một lần, khi mở file đầu tiên) ----
let manager: AcApDocManager | null = null

function getManager(): AcApDocManager {
  if (manager) return manager

  // Chỉ xem: ẩn dòng lệnh kiểu AutoCAD (phải đặt trước createInstance)
  AcApSettingManager.configure({ storageKey: 'cad-viewer.settings' })
  AcApSettingManager.instance.apply(
    { isShowCommandLine: false },
    { persist: false }
  )

  const dwgParserUrl = `./workers/${LIBREDWG_PARSER_WORKER_FILE}`
  AcDbDatabaseConverterManager.instance.register(
    AcDbFileType.DWG,
    new AcDbLibreDwgConverter({
      convertByEntityType: false,
      useWorker: true,
      parserWorkerUrl: dwgParserUrl
    })
  )

  // Font: luôn đọc danh mục mới nhất (không dùng bản lưu cũ trong IndexedDB)
  FontManager.instance.enableFontCache = false
  // Tắt gộp glyph (InstancedMesh) của thư viện: chế độ này làm mất chữ font TTF
  // (khung tên, thuộc tính block). Vẽ từng chữ chậm hơn chút nhưng hiển thị đúng.
  AcTrMTextRenderer.getInstance().setMeshGlyphInstancing(false)
  installTextAlignFix()
  installRemoteFontUrls()
  installVietnameseFonts()

  manager = AcApDocManager.createInstance({
    container,
    busyIndicatorHost: viewerPane,
    autoResize: true,
    useMainThreadDraw: true,
    // Font chữ nằm trong app (./fonts/), không tải từ CDN → nhanh, dùng được offline
    baseUrl: new URL('./', location.href).href,
    webworkerFileUrls: {
      mtextRender: `./workers/${MTEXT_RENDERER_WORKER_FILE}`,
      dwgParser: dwgParserUrl
    },
    simpleUi: {
      host: viewerPane,
      toolbar: { placement: 'right', items: 'default', collapsible: true },
      dockPanel: { defaultOpen: false, defaultHeight: 240, defaultWidth: 280 }
    }
  })!
  return manager
}

/**
 * Font dự phòng: Arial cho font TTF thiếu và chữ tiếng Việt Unicode, simplex cho font SHX
 * thiếu (giống AutoCAD). Đặt lại trước mỗi lần mở vì createInstance trả về bộ mặc định
 * của thư viện (simsun, hztxt — không có chữ tiếng Việt).
 */
function setFallbackFonts() {
  const fonts = FontManager.instance
  fonts.defaultFonts = new Set(['arial', 'simplex', ...fonts.defaultFonts])
}

// ---- Thanh tab sheet: Model / Layout1 / Layout2… ----
const tabsEl = $<HTMLElement>('layout-tabs')
let switching = false

interface SheetInfo { name: string; order: number; btrId: string; empty: boolean }

function listSheets(): { sheets: SheetInfo[]; current: string | undefined } {
  const db = manager?.curDocument?.database
  if (!db?.objects?.layout?.newIterator) return { sheets: [], current: undefined }
  const seen = new Set<string>()
  const sheets: SheetInfo[] = []
  for (const layout of db.objects.layout.newIterator()) {
    const btrId = layout.blockTableRecordId
    if (!btrId || seen.has(btrId)) continue
    seen.add(btrId)
    // Layout trống = không có đối tượng nào (kể cả viewport) trong paper space
    const btr = db.tables.blockTable.getIdAt(btrId)
    let empty = true
    if (btr) for (const _ of btr.newIterator()) { empty = false; break }
    sheets.push({ name: layout.layoutName, order: layout.tabOrder, btrId, empty })
  }
  sheets.sort((a, b) => a.order - b.order)
  return { sheets, current: db.currentSpaceId }
}

function renderTabs() {
  const { sheets, current } = listSheets()
  tabsEl.replaceChildren()
  const show = sheets.length > 1
  tabsEl.hidden = !show
  viewerPane.classList.toggle('has-tabs', show)
  for (const sheet of sheets) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'layout-tab'
    btn.setAttribute('role', 'tab')
    btn.textContent = sheet.name
    const isModel = sheet.order === 0
    if (sheet.empty && !isModel) {
      btn.classList.add('empty')
      btn.append(Object.assign(document.createElement('span'), { className: 'tab-note', textContent: ' (trống)' }))
    }
    btn.title = isModel
      ? 'Không gian Model'
      : sheet.empty
        ? `${sheet.name} không có nội dung — bản vẽ nằm ở Model`
        : `Sheet layout: ${sheet.name}`
    btn.setAttribute('aria-selected', String(sheet.btrId === current))
    btn.disabled = switching
    btn.addEventListener('click', () => switchSheet(sheet))
    tabsEl.append(btn)
  }
}

/** Các sheet giấy đã thu vừa trang trong bản vẽ đang mở */
const fittedSheets = new Set<string>()

function switchSheet(sheet: SheetInfo) {
  const db = manager?.curDocument?.database
  if (!db || switching || db.currentSpaceId === sheet.btrId) return
  switching = true
  setStatus(`Đang chuyển sang ${sheet.name}…`)
  renderTabs()
  // Để trình duyệt vẽ trạng thái "đang chuyển" trước khi dựng sheet
  requestAnimationFrame(() => setTimeout(() => {
    try {
      acdbHostApplicationServices().layoutManager.setCurrentLayoutBtrId(sheet.btrId, db)
      // Lần đầu mở một sheet giấy: thu vừa toàn trang (khung nhìn lưu trong file
      // thường cắt mất khung tên). Lần sau giữ nguyên chỗ người dùng đang xem.
      if (sheet.order !== 0 && !sheet.empty && !fittedSheets.has(sheet.btrId)) {
        fittedSheets.add(sheet.btrId)
        manager?.curView.zoomToFitDrawing(15000)
      }
      setStatus(sheet.empty && sheet.order !== 0
        ? `${sheet.name} trống — file này vẽ toàn bộ ở Model`
        : '')
    } catch (err) {
      console.error(err)
      setStatus(`Không mở được sheet ${sheet.name}`, true)
    } finally {
      switching = false
      renderTabs()
    }
  }, 0))
}

// Cửa chẩn đoán (dùng trong DevTools / kiểm thử tự động)
;(window as unknown as { cadViewer: object }).cadViewer = {
  get manager() { return manager },
  get fonts() { return FontManager.instance },
  listSheets
}

// Đồng bộ khi sheet được đổi từ nơi khác (vd. menu Layout trên thanh công cụ)
acdbHostApplicationServices().layoutManager.events.layoutSwitched.addEventListener(() => renderTabs())

// ---- Mở bản vẽ ----
let opening = false

async function openDrawing(name: string, load: () => Promise<ArrayBuffer>) {
  if (!SUPPORTED.test(name)) {
    setStatus(`Không hỗ trợ file "${name}" — chỉ mở được .dwg và .dxf`, true)
    return
  }
  if (opening) return
  opening = true
  setStatus('Đang mở…')
  try {
    await loadFontAliases()
    let content = await load()
    if (/\.dxf$/i.test(name)) {
      const fix = fixDxf(content)
      content = fix.content
      if (fix.dimLayerFixes || fix.mtextDirFixes) {
        console.info(`[cad-viewer] DXF: sửa layer ${fix.dimLayerFixes} đối tượng trong khối DIM, hướng ${fix.mtextDirFixes} MTEXT`)
      }
    }
    welcome.hidden = true
    const viewer = getManager()
    setFallbackFonts()
    const ok = await viewer.openDocument(name, content, {
      mode: AcEdOpenMode.Read,
      minimumChunkSize: 1000,
      // Hiện cả layer "No Plot" như AutoCAD (chỉ không in, vẫn thấy trên màn hình).
      // Thư viện mặc định ẩn hẳn các layer này → mất hình OLE, ghi chú… đặt trên đó.
      drawNoPlotLayers: true
    })
    if (ok === false) throw new Error('trình đọc không mở được file này')
    fittedSheets.clear()
    renderTabs()
    fileNameEl.textContent = name
    document.title = `${name} — CAD-Viewer`
    setStatus('')
  } catch (err) {
    console.error(err)
    setStatus(`Không mở được "${name}": ${(err as Error).message ?? err}`, true)
    if (!fileNameEl.textContent) welcome.hidden = false
  } finally {
    opening = false
  }
}

function openFile(file: File) {
  void openDrawing(file.name, () => file.arrayBuffer())
}

// Nút chọn file
for (const id of ['open-btn', 'welcome-open']) {
  $<HTMLButtonElement>(id).addEventListener('click', () => fileInput.click())
}
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0]
  if (file) openFile(file)
  fileInput.value = ''
})

// Kéo thả
let dragDepth = 0
window.addEventListener('dragenter', e => {
  if (!e.dataTransfer?.types.includes('Files')) return
  dragDepth++
  dropOverlay.hidden = false
})
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1)
  if (dragDepth === 0) dropOverlay.hidden = true
})
window.addEventListener('dragover', e => e.preventDefault())
window.addEventListener('drop', e => {
  e.preventDefault()
  dragDepth = 0
  dropOverlay.hidden = true
  const file = e.dataTransfer?.files?.[0]
  if (file) openFile(file)
})

// Mở từ tham số ?file=<đường dẫn trên server cục bộ> (dùng khi nhấp đúp file trong Files)
const urlParam = new URLSearchParams(location.search).get('file')
if (urlParam) {
  const name = decodeURIComponent(urlParam.split('/').pop() || 'drawing.dwg')
  void openDrawing(name, async () => {
    const res = await fetch(urlParam)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res.arrayBuffer()
  })
}
