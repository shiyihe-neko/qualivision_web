
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Standard configuration for web deployment
export default defineConfig({
  plugins: [react()],
  optimizeDeps: { include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'lucide-react', 'alasql', 'vega-embed', 'html2canvas', 'docx', 'jszip', 'mediabunny'] },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname,'index.html'),
        'v0.5.1': resolve(__dirname,'v0.5.1/index.html'),
      },
    },
  },
  base: '/',
})
