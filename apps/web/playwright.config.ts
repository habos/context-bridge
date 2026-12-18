import { defineConfig, devices } from '@playwright/test';
import { E2E_ENV, E2E_PORT } from './e2e/env';

/**
 * End-to-end tests for the dashboard. Google sign-in is mocked (see e2e/fixtures.ts); nothing in
 * these tests talks to Google. Needs DATABASE_URL like the integration tests: the global setup
 * migrates a separate `<db>_e2e` database for the app under test.
 */
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: E2E_ENV.APP_URL,
    trace: 'retain-on-failure',
  },
  // Mobile first: the 360 frame is the primary layout; desktop covers the 1440 frames.
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 780 } } },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    // CI tests the production build; locally the dev server is quicker to iterate on.
    command: process.env.CI
      ? `pnpm build && pnpm exec next start --port ${E2E_PORT}`
      : `pnpm exec next dev --port ${E2E_PORT}`,
    url: `${E2E_ENV.APP_URL}/api/health`,
    env: E2E_ENV,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    stdout: 'ignore',
  },
});
