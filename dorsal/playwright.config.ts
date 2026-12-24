import { defineConfig, devices } from '@playwright/test';
import { preinstalledChromium } from './e2e/chromium';

/**
 * One happy path per milestone, on a phone-sized viewport — the product is
 * used one-handed on the metro, so that is what gets tested.
 *
 * Everything here is signed out, against a project that is configured and
 * cannot be reached. That is not a gap in the setup, it is the setup: several
 * of these tests are about what the app says when it cannot connect.
 */
export default defineConfig({
  testDir: './e2e',
  // Those need a session and a database: playwright.dentro.config.ts.
  testIgnore: 'dentro/**',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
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
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'pnpm build && pnpm start',
        url: 'http://localhost:3000/entrar',
        env: {
          NEXT_PUBLIC_SUPABASE_URL: 'https://unreachable.invalid',
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_unreachable',
        },
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
      },
});
