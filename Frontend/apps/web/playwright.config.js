import { defineConfig, devices } from '@playwright/test';

/** Playwright config (Section 14): desktop + mobile viewports. */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'desktop-1280',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'mobile-360',
      use: { ...devices['Pixel 7'], viewport: { width: 360, height: 740 } },
    },
  ],
  webServer: {
    command: 'pnpm dev',
    url: 'http://localhost:5173',
    // The real backend is the app's default target; the suite runs against the
    // mock server, so it opts in the same way a demo deployment does. A server
    // already running on the port must have been started the same way.
    env: { ...process.env, VITE_MOCK: '1' },
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
