import { test as base, expect } from "@playwright/test";

/**
 * Each test looks like a different visitor (its own X-Forwarded-For), so the
 * app's per-IP rate limits behave as they would for real people, without any
 * test-only switch in production code.
 */
export const test = base.extend({
  context: async ({ context }, provide) => {
    const ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    await context.setExtraHTTPHeaders({ "x-forwarded-for": ip });
    await provide(context);
  },
});
export { expect };
