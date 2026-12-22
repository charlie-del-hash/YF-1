import { expect, test } from "./fixtures";
import { startDemo, watchConsole } from "./helpers";

test("the simulator keeps its verdict in view and counts each region's tax", async ({ page }) => {
  const errors = watchConsole(page);
  await startDemo(page);
  await page.goto("/app/mortgage");
  const verdict = page.getByTestId("verdict");
  await expect(verdict).toContainText("Todavía no");
  await expect(verdict).toContainText(/Te faltan 1\.500\s€/);

  // Every main control can be moved with the verdict on screen.
  for (const id of ["sim-price", "sim-savings", "sim-income", "sim-debts", "sim-term"]) {
    await page.locator(`#${id}`).scrollIntoViewIfNeeded();
    await expect(verdict).toBeInViewport();
  }

  // Going back with the keyboard, the focused control isn't left under the bars.
  await page.evaluate(() => window.scrollTo(0, document.querySelector("#sim-income")!.getBoundingClientRect().top + window.scrollY - 110));
  await page.locator("#sim-income").getByRole("slider").evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
  await page.keyboard.press("Shift+Tab");
  const covered = await page.evaluate(() => {
    const el = document.activeElement!;
    const box = el.getBoundingClientRect();
    return !el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  });
  expect(covered).toBe(false);

  // The region comes from the Passport; another one changes the tax.
  const region = page.locator("#sim-region");
  await expect(region).toHaveValue("madrid");
  await expect(page.getByTestId("sim-tax")).toContainText(/13\.200\s€/);
  await region.selectOption("cataluna");
  await expect(page.getByTestId("sim-tax")).toContainText(/22\.000\s€/);
  await expect(page.getByTestId("sim-region-tax")).toContainText(/Cataluña.*22\.000\s€.*10\s?%/);
  await expect(verdict).toContainText(/Te faltan 10\.300\s€/);

  // Or their own figure.
  await expect(page.locator("#sim-costs")).toHaveCount(0);
  await region.selectOption("own");
  await expect(page.locator("#sim-costs")).toBeVisible();
  await expect(verdict).toContainText(/Te faltan 8\.100\s€/);

  // With the money in hand, the bar says what's left in the way, not that all is well.
  await page.locator("#sim-savings").getByRole("slider").press("End");
  await expect(verdict).toContainText(/Justo.*4\d(,\d)?\s?% de tus ingresos si suben los tipos/);
  await expect(verdict).not.toContainText("Tienes el efectivo");

  // Interest rates are one tap away, with their terms explained.
  await expect(page.locator("#sim-fixed")).toBeHidden();
  await page.getByTestId("sim-advanced").locator("summary").first().click();
  await expect(page.locator("#sim-fixed")).toBeVisible();
  await page.getByText("¿Qué es el Euríbor?").click();
  await expect(page.getByText(/Un índice del interés/)).toBeVisible();
  expect(errors).toEqual([]);
});
