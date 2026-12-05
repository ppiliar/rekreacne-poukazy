import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig(({ mode }) => {
  const isE2E = mode === 'e2e'
  const alias: Record<string, string> = {
    '@': fileURLToPath(new URL('./src', import.meta.url))
  }

  if (isE2E) {
    alias['@tauri-apps/api/core'] = fileURLToPath(new URL('./src/tauri-mock/core.ts', import.meta.url))
  }

  return {
    plugins: [vue()],
    resolve: {
      alias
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
