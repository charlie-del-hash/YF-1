import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { startDemo } from "./helpers";

/** Automated accessibility scan (WCAG 2.1 A/AA rules): no serious or critical violations. */
async function scan(page: import("@playwright/test").Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${path} · ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
}

test("public pages have no serious accessibility violations", async ({ page }) => {
  const found: string[] = [];
  for (const path of ["/", "/pricing", "/login", "/legal/privacy"]) found.push(...(await scan(page, path)));
  expect(found).toEqual([]);
});

test("app screens have no serious accessibility violations", async ({ page }) => {
  await startDemo(page);
  const found: string[] = [];
  for (const path of ["/app", "/app/chat", "/app/passport", "/app/mortgage", "/app/savings", "/app/savings/import", "/app/investments", "/app/insurance", "/app/connected-apps", "/app/settings"]) {
    found.push(...(await scan(page, path)));
  }
  expect(found).toEqual([]);
});
