import { expect, test } from "./fixtures";
import { startDemo, watchConsole } from "./helpers";

const PUBLIC = ["/", "/pricing", "/login", "/legal/privacy", "/legal/terms", "/legal/cookies", "/legal/disclaimer"];
const APP = ["/app", "/app/chat", "/app/passport", "/app/mortgage", "/app/savings", "/app/savings/import", "/app/connected-apps", "/app/investments", "/app/insurance", "/app/audit", "/app/settings", "/app/more"];

test("every page renders a single h1 with no console errors, and no page scrolls sideways on a phone", async ({ page }) => {
  const errors = watchConsole(page);
  for (const path of PUBLIC) {
    await page.goto(path);
    await expect(page.locator("h1"), path).toHaveCount(1);
  }
  await startDemo(page);
  for (const path of APP) {
    await page.goto(path);
    await expect(page.locator("h1"), path).toHaveCount(1);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${path} overflows by ${overflow}px`).toBeLessThanOrEqual(1);
  }
  expect(errors).toEqual([]);
});

test("the admin area does not exist for a normal user", async ({ page }) => {
  await startDemo(page);
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(404);
});

test("demo sessions see why they can't upload, and get no upload controls", async ({ page }) => {
  await startDemo(page);
  await page.goto("/app/passport");
  await expect(page.getByTestId("upload-demo-notice")).toBeVisible();
  await expect(page.locator("[data-testid^=file-]")).toHaveCount(0);
  // The sample payslip the server attached is still listed.
  await expect(page.locator("[data-doc=payslip][data-has=true]")).toBeVisible();
  // Sample data that looks verified says it's a sample.
  await expect(page.locator('[data-field="accounts.liquid_savings"]')).toContainText(/Verificado con el banco\s*Demo/);
});
