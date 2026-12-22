import { expect, test } from "./fixtures";
import { completeOnboarding, signInWithMagicLink, uniqueEmail } from "./helpers";

// D38. The reason it exists: 5.000 typed instead of 25.000 went unnoticed for a day.
test("a wrong figure is caught and fixed in the review, and the Passport has the right one", async ({ page }) => {
  await signInWithMagicLink(page, uniqueEmail("review"));
  await completeOnboarding(page, { name: "Ana", income: "2.400", essential: "1.300", savings: "5.000", debts: "150", stopAtReview: true });

  const row = page.locator('[data-review="accounts.liquid_savings"]');
  await expect(row).toContainText(/5\.000\s€/);
  await expect(page.locator("[data-doubt]")).toHaveCount(0);
  await expect(page.locator('[data-review="personal.age"]')).toContainText("Sin responder");

  // Leaving half-way comes back to the review, not to the start or to the app.
  await page.goto("/app");
  await page.waitForURL("**/onboarding");
  await row.getByTestId("edit-accounts.liquid_savings").click();
  await page.getByRole("dialog").getByRole("textbox").fill("25.000");
  await page.getByRole("dialog").getByRole("button", { name: "Guardar" }).click();
  await expect(row).toContainText(/25\.000\s€/);

  await page.getByTestId("edit-name").click();
  await page.getByRole("dialog").getByRole("textbox").fill("Ana María");
  await page.getByRole("dialog").getByRole("button", { name: "Guardar" }).click();
  await expect(page.locator('[data-review="name"]')).toContainText("Ana María");

  await page.getByTestId("onboarding-finish").click();
  await page.waitForURL("**/app");
  await page.goto("/app/passport");
  await expect(page.getByTestId("value-accounts.liquid_savings")).toHaveText(/25\.000\s€/);
  // Greeted once.
  await page.goto("/app/chat");
  await expect(page.locator("[data-sender=agent]")).toHaveCount(1);
});

test("answers that don't fit together get a question, and never block", async ({ page }) => {
  await signInWithMagicLink(page, uniqueEmail("doubts"));
  await completeOnboarding(page, { name: "Leo", income: "1.200", essential: "1.300", savings: "25", debts: "0", stopAtReview: true });
  await expect(page.locator("[data-doubt=overspending]")).toBeVisible();
  await expect(page.locator("[data-doubt=tiny_amount]")).toContainText(/¿Querías decir 25\.000\s€\?/);
  await page.getByTestId("onboarding-finish").click();
  await page.waitForURL("**/app");
});
