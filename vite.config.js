import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  build: {
    target: 'es2020',
    outDir: 'dist',
    minify: 'esbuild'
  },
  server: {
    port: 5173,
    strictPort: false
  }
})
