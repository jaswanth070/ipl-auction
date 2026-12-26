import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const api = 'http://127.0.0.1:8787'
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173, strictPort: true,
    // The server compares Host with Origin, so the proxy must pass Host through.
    proxy: { '/api': { target: api, changeOrigin: false }, '/ws': { target: api, ws: true, changeOrigin: false } },
  },
})
