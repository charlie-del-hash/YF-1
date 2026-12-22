import { expect, test } from "./fixtures";
import { completeOnboarding, signInWithMagicLink, startDemo, uniqueEmail } from "./helpers";

// D37: home opens with one thing to do, and nothing empty.
test("a new user's home shows one next step without scrolling, and leaves out what is still empty", async ({ page }) => {
  await signInWithMagicLink(page, uniqueEmail("home"));
  await completeOnboarding(page, { name: "Ana", income: "2.400", essential: "1.300", savings: "25.000", debts: "150" });

  const step = page.getByTestId("next-step");
  await expect(step).toHaveAttribute("data-step-kind", "start_plan");
  await expect(step).toContainText(/200\.000\s€/);
  await expect(step.getByRole("button")).toBeInViewport();
  await expect(page.getByTestId("value-found")).toHaveCount(0);
  await expect(page.getByTestId("task-board")).toHaveCount(0);
  // The same mission isn't offered twice.
  await expect(page.getByTestId("start-mortgage_ready_90")).toHaveCount(1);

  await step.getByRole("button").click();
  await page.waitForURL("**/app/missions/**");
});

test("home shows what the agents are doing, then each approval once", async ({ page }) => {
  await startDemo(page);
  await page.getByTestId("start-cut_spending").click();
  await expect(page.getByTestId("mission-card")).toHaveCount(1);
  await expect(page.getByTestId("start-cut_spending")).toHaveCount(0);

  await expect(page.getByTestId("approval-item")).toHaveCount(1, { timeout: 30_000 });
  await expect(page.getByTestId("approve")).toHaveCount(1);
  await expect(page.getByTestId("next-step")).toHaveCount(0);
  await page.getByTestId("approve").click();

  // Approved cuts become the user's to-dos, and lead to where they're confirmed.
  await expect(page.getByTestId("task-board")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("task-board").getByRole("link").first().click();
  await page.waitForURL("**/app/savings");
});

test("agent permissions live in Settings, one tap from home", async ({ page }) => {
  await startDemo(page);
  await page.getByRole("link", { name: "Elegir qué puede hacer cada agente" }).click();
  await page.waitForURL("**/app/settings#agentes");
  const toggle = page.getByTestId("perm-savings-propose_actions");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
});
