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
  // The other usual bills are still there, and this one isn't.
  await expect(page.getByTestId("quick-costs").getByRole("button", { name: "Luz, agua y gas" })).toBeVisible();
  await expect(page.getByTestId("quick-costs").getByRole("button", { name: "Teléfono e internet" })).toHaveCount(0);
  // A travel pass starts as essential, so nobody proposes cancelling it.
  await page.getByTestId("quick-costs").getByRole("button", { name: "Transporte" }).click();
  await expect(page.getByLabel("Es imprescindible")).toBeChecked();
  await page.keyboard.press("Escape");

  await page.goto("/app/connected-apps");
  await expect(page.locator("[data-app=glovo]").getByText("Me interesa", { exact: true })).toBeVisible();
  const glovo = page.getByRole("switch", { name: "Me interesa: Glovo" });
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
  // Added by hand, a travel pass starts as essential too, until they say it isn't.
  await page.getByRole("button", { name: "Añadir gasto" }).click();
  const essential = page.getByLabel("Es imprescindible");
  await expect(essential).not.toBeChecked();
  await page.getByLabel("Tipo").selectOption("transport");
  await expect(essential).toBeChecked();
  await essential.uncheck();
  await page.getByLabel("Tipo").selectOption("insurance");
  await expect(essential).not.toBeChecked();
  await page.keyboard.press("Escape");
  const rows = page.getByTestId("recurring-costs").locator("li:visible");
  await expect(rows).toHaveCount(5);
  await page.getByTestId("more-costs").locator("summary").click();
  await expect(rows).toHaveCount(13);

  // Waiting for the user isn't "under way".
  await page.getByTestId("start-cut_spending").click();
  await expect(page.getByTestId("approve")).toBeVisible({ timeout: 30_000 });
  await page.goto("/app/savings");
  const ask = page.getByTestId("ask-cut_spending");
  await expect(ask).toContainText("La propuesta está lista");
  await ask.getByRole("link", { name: "Ver la propuesta" }).click();
  await page.getByTestId("approve").click();
  await expect(page.locator("[data-mission-status=completed]")).toBeVisible({ timeout: 20_000 });

  // The bills to deal with come first, and none is folded away.
  await page.goto("/app/savings");
  await ask.getByTestId("last-cut_spending").locator("summary").click();
  await expect(ask).toContainText(/5 recortes · 202,88\s€/);
  const pending = page.locator("[data-cost][data-status=to_cancel]");
  const count = await pending.count();
  expect(count).toBeGreaterThan(1);
  await expect(page.locator("[data-cost][data-status=to_cancel]:visible")).toHaveCount(count);
  await expect(rows.first()).toHaveAttribute("data-status", "to_cancel");
});

// D43
test("a cut that's already in the spending figure isn't added again, even on the same day", async ({ page }) => {
  await startDemo(page);
  await page.goto("/app/savings");
  await page.getByTestId("start-cut_spending").click();
  await page.getByTestId("approve").click({ timeout: 30_000 });
  await expect(page.locator("[data-mission-status=completed]")).toBeVisible({ timeout: 20_000 });

  // The limit on variable spending is done, and then the figure goes from 620 € to 495 €.
  await page.goto("/app");
  await page.getByTestId("todo-done").click();
  await expect(page.getByTestId("todo-done")).toHaveCount(0);
  await page.goto("/app/passport");
  await page.getByTestId("edit-expenses.discretionary_monthly").click();
  await page.getByRole("dialog").getByRole("textbox").fill("495");
  await page.getByRole("dialog").getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByTestId("value-expenses.discretionary_monthly")).toContainText("495");

  // The same with a bill: it goes from 72 € to 45 €, and essential spending from 1.490 € to 1.463 €.
  await page.goto("/app/savings");
  const phone = page.locator('[data-cost="Fibra + móvil"]');
  await phone.getByTestId("confirm-changed").click();
  await page.getByLabel(/Precio nuevo/).fill("45");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(phone).toHaveAttribute("data-status", "active");
  await page.goto("/app/passport");
  await page.getByTestId("edit-expenses.essential_monthly").click();
  await page.getByRole("dialog").getByRole("textbox").fill("1463");
  await page.getByRole("dialog").getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByTestId("value-expenses.essential_monthly")).toContainText("1.463");

  // 2.650 − 1.463 − 495 − 180 = 512 € left, plus 45,88 € of cuts still to make. Not another 125 € or 27 €.
  await page.goto("/app/savings");
  await page.getByTestId("start-emergency_fund").click();
  await expect(page.getByTestId("mission-result")).toContainText(/557,88\s€/, { timeout: 30_000 });
});
