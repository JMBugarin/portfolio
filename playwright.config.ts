import { defineConfig, devices } from '@playwright/test'

const baseURL = process.env.QA_BASE ?? 'http://localhost:4331'
const port = new URL(baseURL).port || '4331'

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  fullyParallel: true,
  workers: 4,
  use: {
    baseURL,
    viewport: { width: 1280, height: 800 },
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chrome', use: { channel: 'chrome', launchOptions: { args: ['--enable-unsafe-swiftshader'] } } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
    // Tests tagged @desktop look at fixed places in a wide window.
    { name: 'iphone', use: devices['iPhone 15'], testMatch: 'site.spec.ts', grepInvert: /@desktop/ },
  ],
  webServer: {
    command: `npm run build && npx astro preview --port ${port} --ignore-lock`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
