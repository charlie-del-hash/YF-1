import { defineConfig, devices } from '@playwright/test';
import { preinstalledChromium } from './e2e/chromium';

/**
 * The signed-in half: real accounts on a real Supabase running in Docker.
 *
 * Run it with `pnpm test:e2e:dentro`, which starts the database and builds the
 * app against it. Every serious bug found in the review of December 2026 was on
 * this side of the door, where nothing had ever been able to look.
 */
export default defineConfig({
  testDir: './e2e/dentro',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  timeout: 45_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:3010',
    locale: 'es-ES',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'movil',
      use: {
        ...devices['Pixel 7'],
        launchOptions: { executablePath: preinstalledChromium() },
      },
    },
  ],
  webServer: {
    command: 'pnpm exec next start -p 3010',
    url: 'http://localhost:3010/entrar',
    // Never whatever happens to be on the port: a stale build passes, or
    // fails, for reasons that are not in the code.
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
