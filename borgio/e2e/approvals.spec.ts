import { expect, test } from "./fixtures";
import { startDemo, watchConsole } from "./helpers";

test("approving in Mission Control updates the mission, tracker and audit trail; pause-all stops work", async ({ page }) => {
  const errors = watchConsole(page);
  await startDemo(page);

  // Pause first: a new mission must not advance past its first step.
  await page.getByTestId("pause-all").click();
  await expect(page.getByTestId("pause-panel")).toHaveAttribute("data-paused", "true");
  await page.getByTestId("start-cut_spending").click();
  await expect(page.getByTestId("mission-card").first()).toBeVisible();
  await page.waitForTimeout(3_000);
  await page.reload();
  const done = await page.locator("[data-testid=mission-card] [data-step-status=done]").count();
  expect(done).toBeLessThanOrEqual(1);

  await page.getByTestId("pause-all").click();
  await expect(page.getByTestId("pause-panel")).toHaveAttribute("data-paused", "false");
  const item = page.getByTestId("approval-item").first();
  await expect(item).toBeVisible({ timeout: 30_000 });
  await item.getByTestId("approve").click();
  await expect(page.getByTestId("approval-item")).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId("value-found")).toContainText(/202,88\s€/, { timeout: 15_000 });

  await page.goto("/app/audit");
  await expect(page.getByTestId("activity-feed")).toContainText(/Aprobaste: Aplicar los recortes propuestos/);
  await expect(page.getByTestId("activity-feed")).toContainText(/Pausaste todos los agentes/);
  expect(errors).toEqual([]);
});

test("rejecting the 90-day plan is recorded and activates nothing", async ({ page }) => {
  await startDemo(page);
  await page.goto("/app/mortgage");
  await page.getByTestId("start-mortgage_ready_90").click();
  await page.waitForURL("**/app/missions/**");
  await page.getByTestId("reject").click({ timeout: 30_000 });
  await expect(page.locator("[data-mission-status=completed]")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("[data-step=activate]")).toHaveAttribute("data-step-status", "rejected");
  await page.goto("/app/audit?actor=user");
  await expect(page.getByTestId("activity-feed")).toContainText(/Rechazaste: Activar el plan/);
});
