import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: 0,
  use: {
    baseURL: 'http://localhost:4173',
    headless: true
  },
  webServer: {
    command: 'bun run dev:e2e',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 120_000
  }
})
