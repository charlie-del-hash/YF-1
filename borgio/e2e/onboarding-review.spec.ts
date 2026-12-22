import { expect, test } from "./fixtures";
import AxeBuilder from "@axe-core/playwright";
import { completeOnboarding, onboardingSteps, signInWithMagicLink, uniqueEmail } from "./helpers";

// D38. The reason it exists: 5.000 typed instead of 25.000 went unnoticed for a day.
test("a wrong figure is caught and fixed in the review, and the Passport has the right one", async ({ page }) => {
  await signInWithMagicLink(page, uniqueEmail("review"));
  await completeOnboarding(page, { name: "Ana", income: "2.400", essential: "1.300", savings: "5.000", debts: "150", stopAtReview: true });

  // The chat stays at the bottom of the page; the review has to open at its top.
  await expect(page.getByTestId("review-heading")).toBeInViewport();
  await expect(page.getByTestId("review-heading")).toBeFocused();
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0].target.join(" ")}`)).toEqual([]);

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

  // Finishing from two tabs at once greets once.
  const other = await page.context().newPage();
  await other.goto("/onboarding");
  await other.waitForLoadState("networkidle");
  await Promise.all([page.getByTestId("onboarding-finish").click(), other.getByTestId("onboarding-finish").click()]);
  await Promise.all([page.waitForURL("**/app"), other.waitForURL("**/app")]);
  await other.close();
  await page.goto("/app/passport");
  await expect(page.getByTestId("value-accounts.liquid_savings")).toHaveText(/25\.000\s€/);
  await page.goto("/app/chat");
  await expect(page.locator("[data-sender=agent]")).toHaveCount(1);
});

test("answers that don't fit together get a question, and never block", async ({ page }) => {
  await signInWithMagicLink(page, uniqueEmail("doubts"));
  await completeOnboarding(page, { name: "Leo", income: "1.200", essential: "1.300", savings: "25", debts: "0", stopAtReview: true });
  await expect(page.locator("[data-doubt=overspending]")).toBeVisible();
  await expect(page.locator("[data-doubt=small_savings]")).toContainText(/¿Querías decir 25\.000\s€\?/);
  await page.getByTestId("onboarding-finish").click();
  await page.waitForURL("**/app");
});

test("someone retired who isn't buying is asked for nothing that doesn't apply", async ({ page }) => {
  await signInWithMagicLink(page, uniqueEmail("retired"));
  await page.waitForURL("**/onboarding");
  const { input, send, skip, choose } = onboardingSteps(page);
  await skip(); // name
  await choose(/jubilad/i);
  await send("1.200"); // no question about months in the job
  await skip(); // age
  await skip(); // region
  await send("900");
  await skip(); // discretionary
  await send("60"); // little money saved is an ordinary answer
  await send("0");
  await skip(); // missed payments
  await input.getByRole("button", { name: /no pienso comprar/i }).click();

  await expect(page.getByTestId("onboarding-review")).toBeVisible();
  // Never the start of the email address, which signing up had filled in.
  await expect(page.locator('[data-review="name"]')).toContainText("Sin responder");
  await expect(page.locator("[data-doubt]")).toHaveCount(0);
  await expect(page.locator('[data-review="employment.tenure_months"]')).toHaveCount(0);

  // Changing their mind about a home brings up its question; changing back hides it.
  const intent = page.getByTestId("edit-goals.home_intent");
  const price = page.locator('[data-review="goals.target_home_price"]');
  await expect(price).toHaveCount(0);
  await intent.click();
  await page.getByRole("dialog").getByRole("combobox").selectOption({ label: "En los próximos 12 meses" });
  await page.getByRole("dialog").getByRole("button", { name: "Guardar" }).click();
  await expect(price).toContainText("Sin responder");
  await intent.click();
  await page.getByRole("dialog").getByRole("combobox").selectOption({ label: "No pienso comprar" });
  await page.getByRole("dialog").getByRole("button", { name: "Guardar" }).click();
  await expect(price).toHaveCount(0);

  await page.getByTestId("onboarding-finish").click();
  await page.waitForURL("**/app");
  await page.goto("/app/passport");
  await expect(page.getByTestId("passport-missing")).toHaveCount(0);
  await expect(page.getByTestId("section-employment").locator("[data-field='employment.tenure_months']")).toHaveCount(0);
});
