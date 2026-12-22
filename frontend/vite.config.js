import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { cloudflare } from '@cloudflare/vite-plugin'

// Trên Cloudflare Pages (CF_PAGES=1), trình duyệt gọi API qua /api cùng domain;
// functions/api/[[path]].js chuyển tiếp sang backend trong VITE_API_BASE_URL. Nhờ đó cookie
// refresh là cookie first-party và không bị Safari/iOS chặn (tải lại trang không bị đăng xuất).
// Đặt VITE_API_DIRECT=true để quay lại gọi thẳng backend.
const useSameOriginApi = process.env.CF_PAGES === '1' && process.env.VITE_API_DIRECT !== 'true'

export default defineConfig({
  plugins: [
    react(),
    cloudflare(),
  ],
  define: useSameOriginApi
    ? { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/api') }
    : {},
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    },
    host: '0.0.0.0',
    port: 5173,

    proxy: {
      '/api': {
        target: 'http://localhost:8081',
        changeOrigin: true,
      },
    },
  },
})
