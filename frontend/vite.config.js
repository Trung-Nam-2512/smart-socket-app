import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'https://smartsocket.nguyentrungnam.com',
        changeOrigin: true,
        secure: true,
      },
      '/ws-sensor-sockjs': {
        target: 'https://smartsocket.nguyentrungnam.com',
        changeOrigin: true,
        ws: true,
        secure: true,
      },
    },
  },
})
