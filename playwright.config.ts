import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  // The default project runs everything at desktop width. `*.responsive.spec.ts` files run once per
  // phone, tablet and desktop width (they must be written to be width-agnostic).
  // Everything runs without WebGL, which is how the storefront is seen on a machine that cannot show the 3D house:
  // every page and every purchase must work there. `house.live.spec.ts` is the one file that runs in the live rooms.
  projects: [
    { name: 'desktop', testIgnore: [/.*\.responsive\.spec\.ts$/, /.*\.live\.spec\.ts$/] },
    { name: 'live', testMatch: /.*\.live\.spec\.ts$/, use: { launchOptions: { args: ['--enable-gpu', '--ignore-gpu-blocklist'] }, reducedMotion: 'no-preference' } },
    { name: 'mobile-390', testMatch: /.*\.responsive\.spec\.ts$/, use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: 'tablet-768', testMatch: /.*\.responsive\.spec\.ts$/, use: { viewport: { width: 768, height: 1024 }, hasTouch: true } },
    { name: 'wide-1440', testMatch: /.*\.responsive\.spec\.ts$/, use: { viewport: { width: 1440, height: 900 } } },
  ],
  use: {
    baseURL: 'http://127.0.0.1:3000',
    browserName: 'chromium',
    ...(process.platform === 'win32' ? { channel: 'chrome' } : {}),
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
    launchOptions: { args: ['--disable-3d-apis'] },
    // Auth/reset flows contain credentials and one-time tokens. Do not record traces.
    trace: 'off',
    video: 'off',
    screenshot: 'only-on-failure',
  },
});
