import { defineConfig, devices } from '@playwright/test'

// The end-to-end specs of the web (record 0007): the built app, a desktop and a 360-pixel phone. CI installs Playwright's Chromium; on a
// developer's machine the installed Chrome is used, so nothing is downloaded.
const PORT = 3100
const channel = process.env['CI'] ? {} : { channel: 'chrome' }

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? 'github' : 'list',
  use: { baseURL: `http://localhost:${String(PORT)}`, trace: 'retain-on-failure', ...channel },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 800 } } }
  ],
  webServer: {
    command: `npm run build && npm run start -- --port ${String(PORT)}`,
    url: `http://localhost:${String(PORT)}/uk`,
    reuseExistingServer: !process.env['CI'],
    timeout: 180000
  }
})
