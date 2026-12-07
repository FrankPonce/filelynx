import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end suite: drives the real workspace in Chromium against a *production build*
 * (vite build + vite preview), so it tests what ships and never races the dev server's
 * dependency optimiser. Set WORKSPACE_URL to test another deployment instead.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.WORKSPACE_URL ?? 'http://localhost:4173',
    acceptDownloads: true,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: /media\.spec\.ts/ },
    // Audio/video needs Google Chrome: Playwright's Chromium has no H.264/AAC codecs.
    { name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' }, testMatch: /media\.spec\.ts/ },
  ],
  webServer: [
    {
      command: 'pnpm --filter @filelynx/workspace build && pnpm --filter @filelynx/workspace preview',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 300_000,
    },
  ],
});
