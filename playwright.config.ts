import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env['TEST_PORT'] ?? 4395);
const studio = Number(process.env['STUDIO_PORT'] ?? 4394);

// The machines that check a change on GitHub have few and slow cores. They get more time for the same tests.
const patience = process.env['CI'] ? 3 : 1;

/** Browser tests. Headless browsers draw in software here, so pictures are small and time limits generous. */
export default defineConfig({
  testDir: 'tests/browser',
  outputDir: 'test-results',
  timeout: 60_000 * patience,
  fullyParallel: true,
  expect: { timeout: 20_000 * patience },
  workers: Number(process.env['TEST_WORKERS'] ?? 3),
  forbidOnly: !!process.env['CI'],
  retries: 0,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  webServer: [
    {
      command: `pnpm exec vite tests/browser/app --port ${port} --strictPort --host localhost`,
      url: `http://localhost:${port}`,
      reuseExistingServer: false,
    },
    {
      command: `pnpm exec vite apps/studio --port ${studio} --strictPort --host localhost`,
      url: `http://localhost:${studio}`,
      reuseExistingServer: false,
    },
  ],
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: (
            process.env['CHROMIUM_DRAWS_WITH'] ?? '--use-angle=swiftshader --enable-unsafe-swiftshader'
          ).split(' '),
        },
      },
    },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        // At its start it gives the graphics a few seconds to answer. On a slow machine that is too short, and it then
        // refuses WebGL until it is closed.
        launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true } },
      },
    },
    {
      name: 'webkit',
      use: {
        ...devices['Desktop Safari'],
        // For machines where the libraries it needs cannot be installed: a copy that brings its own.
        launchOptions: process.env['WEBKIT_PATH'] ? { executablePath: process.env['WEBKIT_PATH'] } : {},
      },
    },
  ],
});
