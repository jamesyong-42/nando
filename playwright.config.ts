import { defineConfig, devices } from '@playwright/test';

// Another checkout's tests can run beside these on a port of their own: a server that is
// already up on the port is taken for this build's.
const port = Number(process.env.E2E_PORT) || 4322;
const isCI = Boolean(process.env.CI);

const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } };
const phone = { ...devices['Pixel 7'] };

/**
 * Two kinds of browser tests share this config:
 * - `tests/e2e`: behaviour checks that run in CI (`pnpm test:e2e`).
 * - `tests/visual`: full-page screenshots compared with a local baseline in `.visual/`
 *   (`pnpm test:visual`). They are never committed; see CLAUDE.md → "Visual regression".
 * Both run against the production build in `dist/`, served by `astro preview`.
 */
export default defineConfig({
  testDir: 'tests',
  outputDir: 'test-results',
  snapshotPathTemplate: '.visual/{projectName}/{arg}{ext}',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  // CI's machines have no graphics card: WebGL is drawn in software there, a few frames a
  // second, and what the scenes do takes longer in proportion.
  timeout: isCI ? 90_000 : 30_000,
  expect: { timeout: isCI ? 15_000 : 5_000 },
  reporter: isCI ? [['list'], ['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
    // Headless Chromium on Linux rounds the letters' widths to whole pixels, and lines
    // come out longer than anywhere else. This leaves them as they are.
    launchOptions: { args: ['--font-render-hinting=none'] },
  },
  webServer: {
    // `--ignore-lock` keeps the server in the foreground. Without it, Astro 7 detaches
    // the preview server when it detects an AI agent, and Playwright sees it exit.
    command: `pnpm exec astro preview --port ${port} --ignore-lock`,
    url: `http://localhost:${port}/`,
    reuseExistingServer: !isCI,
    timeout: 60_000,
  },
  projects: [
    { name: 'desktop', testDir: 'tests/e2e', use: desktop },
    { name: 'phone', testDir: 'tests/e2e', use: phone },
    {
      name: 'visual-desktop',
      testDir: 'tests/visual',
      use: { ...desktop, deviceScaleFactor: 1 },
    },
    {
      name: 'visual-phone',
      testDir: 'tests/visual',
      use: { ...phone, viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 },
    },
  ],
});
