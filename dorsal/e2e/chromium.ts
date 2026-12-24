import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Some CI images ship a Chromium that Playwright did not download itself, at a
 * revision its version manifest does not know. Point at it rather than pulling
 * a second copy: set PLAYWRIGHT_CHROMIUM_PATH, or drop it under
 * PLAYWRIGHT_BROWSERS_PATH and this finds it. Falls back to Playwright's own
 * managed browser, which is what a normal machine uses.
 */
export function preinstalledChromium(): string | undefined {
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) return process.env.PLAYWRIGHT_CHROMIUM_PATH;
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (!root || !existsSync(root)) return undefined;
  for (const entry of readdirSync(root)) {
    if (!entry.startsWith('chromium-')) continue;
    // Playwright renamed the folder; images carry either.
    for (const folder of ['chrome-linux64', 'chrome-linux']) {
      const candidate = join(root, entry, folder, 'chrome');
      if (existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}
