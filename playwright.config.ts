import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:3000',
    browserName: 'chromium',
    ...(process.platform === 'win32' ? { channel: 'chrome' } : {}),
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
    // Auth/reset flows contain credentials and one-time tokens. Do not record traces.
    trace: 'off',
    video: 'off',
    screenshot: 'only-on-failure',
  },
});
