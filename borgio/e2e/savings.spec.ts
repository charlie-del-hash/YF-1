import { expect, test } from "./fixtures";
import { completeOnboarding, signInWithMagicLink, startDemo, uniqueEmail } from "./helpers";

test("Savings starts from the usual bills, takes 'nothing' for an answer, and connected apps are one list", async ({ page }) => {
  await signInWithMagicLink(page, uniqueEmail("savings"));
  await completeOnboarding(page, { name: "Ana", income: "2.400", essential: "1.300", savings: "25.000", debts: "150" });
  await page.goto("/app/savings");

  // No bills and nothing to spend on is an answer, not a dead end.
  await expect(page.getByTestId("start-cut_spending")).toHaveCount(0);
  await page.getByTestId("edit-expenses.discretionary_monthly").click();
  await page.getByRole("dialog").getByRole("textbox").fill("0");
  await page.getByRole("dialog").getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText(/Gastos variables al mes: 0\s€/)).toBeVisible();

  // A usual bill comes with its name and type, and asks for the amount.
  await page.getByTestId("quick-costs").getByRole("button", { name: "Teléfono e internet" }).click();
  await expect(page.getByLabel("Importe")).toBeFocused();
  await page.getByLabel("Importe").fill("45");
  await page.getByRole("dialog").getByRole("button", { name: "Guardar" }).click();
  await expect(page.locator('[data-cost="Teléfono e internet"]')).toContainText(/45\s€/);
  await expect(page.getByTestId("start-cut_spending")).toBeInViewport();

  await page.goto("/app/connected-apps");
  const glovo = page.getByRole("switch", { name: "Me interesa Glovo" });
  await expect(glovo).toHaveAttribute("aria-checked", "false");
  await glovo.click();
  await expect(glovo).toHaveAttribute("aria-checked", "true");
  await page.locator("[data-app=glovo] summary").click();
  await expect(page.locator("[data-app=glovo]")).toContainText("Pedidos y gasto mensual");
});

test("a long list of bills is folded, and a search for cuts is one tap away", async ({ page }) => {
  await startDemo(page);
  await page.goto("/app/savings");
  await expect(page.getByTestId("start-cut_spending")).toBeInViewport();
  const rows = page.getByTestId("recurring-costs").locator("li:visible");
  await expect(rows).toHaveCount(5);
  await page.getByTestId("more-costs").locator("summary").click();
  await expect(rows).toHaveCount(13);
});
