import { defineConfig } from 'vite'

export default defineConfig({
  // Đường dẫn tương đối để chạy được ở mọi thư mục cài đặt
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 8000
  },
  server: { port: 5173, host: '127.0.0.1' },
  preview: { port: 4173, host: '127.0.0.1' }
})
