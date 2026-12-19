import { expect, test } from "./fixtures";
import { startDemo, watchConsole } from "./helpers";

test("asking '¿Puedo comprar una casa de 220.000 €?' runs the agents and answers with calculator figures", async ({ page }) => {
  const errors = watchConsole(page);
  await startDemo(page);
  await page.goto("/app/chat");
  await page.getByTestId("chat-input").fill("¿Puedo comprar una casa de 220.000 €?");
  await page.getByTestId("chat-send").click();

  const result = page.getByTestId("affordability-result");
  await expect(result).toBeVisible({ timeout: 30_000 });
  await expect(result).toContainText("Todavía no");
  await expect(result).toContainText(/66\.000\s€/);
  await expect(result).toContainText(/1\.500\s€/);
  await expect(result).toContainText(/732,56\s€/);

  // The mission's steps are recorded with evidence.
  // (the link sits under the sticky composer when scrolled to; follow it directly)
  await page.goto((await page.getByTestId("mission-detail-link").last().getAttribute("href"))!);
  await expect(page.locator("[data-step=gather][data-step-status=done]")).toBeVisible();
  await expect(page.locator("[data-step=verdict][data-step-status=done]")).toBeVisible();
  expect(errors).toEqual([]);
});

test("the English toggle switches the UI and the Coordinator answers in English", async ({ page }) => {
  await startDemo(page);
  await page.goto("/app/chat");
  await page.locator("[data-testid=language-switch]:visible").first().click();
  await expect(page.getByRole("heading", { name: "Coordinator" })).toBeVisible();
  await page.getByTestId("chat-input").fill("Can I buy a €220,000 home?");
  await page.getByTestId("chat-send").click();
  await expect(page.getByTestId("affordability-result")).toContainText("Not yet", { timeout: 30_000 });
});
