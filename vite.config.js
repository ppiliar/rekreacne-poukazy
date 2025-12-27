import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig(({ mode }) => {
  const isE2E = mode === 'e2e'

  return {
    plugins: [vue()],
    resolve: {
      alias: isE2E
        ? {
            '@tauri-apps/api/core': fileURLToPath(new URL('./src/tauri-mock/core.js', import.meta.url))
          }
        : {}
    },
    build: {
      target: 'es2020',
      outDir: 'dist',
      minify: 'esbuild'
    },
    server: {
      port: 5173,
      strictPort: false
    }
  }
})
