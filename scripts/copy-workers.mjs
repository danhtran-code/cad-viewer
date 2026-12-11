// Chép các file worker + wasm (bộ đọc DWG, bộ vẽ chữ MTEXT) vào public/workers
// để Vite phục vụ nguyên trạng. Chạy tự động trước dev/build.
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const dest = 'public/workers'
mkdirSync(dest, { recursive: true })

const files = [
  ['node_modules/@mlightcad/libredwg-converter/dist', 'libredwg-parser-worker.js'],
  ['node_modules/@mlightcad/libredwg-converter/dist', 'libredwg-web.wasm'],
  ['node_modules/@mlightcad/cad-simple-viewer/dist', 'mtext-renderer-worker.js']
]
for (const [dir, name] of files) {
  copyFileSync(join(dir, name), join(dest, name))
  console.log(`copied ${name}`)
}
