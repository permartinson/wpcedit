// Screen tests (npm run test:screen): the built app is started with
// `vite preview` and driven in Chromium by Playwright. See tests/screen/.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/screen',
  // Snapshot files are the same on every computer, so no platform in the name
  snapshotPathTemplate: '{testDir}/snapshots/{arg}{ext}',
  // Screenshots and traces of failed tests (ignored by git)
  outputDir: 'test-results',
  fullyParallel: true,
  timeout: 120000,
  // How long to wait for what a test expects to see. A busy computer needs
  // several seconds to make a sound, and a test that passes doesn't get slower.
  expect: { timeout: 30000 },
  reporter: [['list']],
  use: {
    // A missing button or field fails the test after 30 seconds
    actionTimeout: 30000,
    baseURL: 'http://localhost:4173/wpcedit/',
    viewport: { width: 1400, height: 1000 },
    deviceScaleFactor: 1,
    screenshot: 'only-on-failure',
    // Without the fades between views, which every step otherwise waits for.
    // Tests that call withFades (tests/screen/waits.mjs) have them.
    contextOptions: { reducedMotion: 'reduce' },
    launchOptions: {
      // Only needed where Playwright's own Chromium cannot be installed
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
    },
  },
  webServer: {
    command: 'npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173/wpcedit/',
    reuseExistingServer: !process.env.CI,
  },
});
