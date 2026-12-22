import { expect, test } from "./fixtures";
import { completeOnboarding, signInWithMagicLink, startDemo, uniqueEmail } from "./helpers";

// D37: home opens with one thing to do, and nothing empty.
test("a new user's home shows one next step without scrolling, and leaves out what is still empty", async ({ page }) => {
  await signInWithMagicLink(page, uniqueEmail("home"));
  await completeOnboarding(page, { name: "Ana", income: "2.400", essential: "1.300", savings: "25.000", debts: "150" });

  const step = page.getByTestId("next-step");
  await expect(step).toHaveAttribute("data-step-kind", "start_plan");
  await expect(step).toContainText(/200\.000\s€/);
  // Fully visible, and not under the tab bar.
  const button = (await step.getByRole("button").boundingBox())!;
  const tabs = (await page.locator("nav").last().boundingBox())!;
  expect(button.y + button.height).toBeLessThan(tabs.y);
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
  // The cuts can be read before approving them.
  await expect(page.getByTestId("approval-preview")).toContainText("HBO Max");
  await expect(page.getByTestId("approval-preview")).toContainText(/202,88\s€/);
  await page.getByTestId("approve").click();
  await expect(page.getByTestId("task-board")).toBeVisible({ timeout: 15_000 });

  // A to-do with no bill behind it is closed right there.
  const before = await page.getByTestId("task-board").locator("li").count();
  await page.getByTestId("todo-done").click();
  await expect(page.getByTestId("todo-done")).toHaveCount(0);
  await expect(page.getByTestId("task-board").locator("li")).toHaveCount(before);

  // The rest lead to Savings, where a renegotiated bill keeps its new price and only the difference counts.
  await page.getByTestId("task-board").getByRole("link").first().click();
  await page.waitForURL("**/app/savings");
  const phone = page.locator('[data-cost="Fibra + móvil"]');
  await expect(phone).toContainText("Para cambiar");
  await phone.getByTestId("confirm-changed").click();
  await page.getByLabel(/Precio nuevo/).fill("80");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "más bajo" })).toBeVisible();
  await page.getByLabel(/Precio nuevo/).fill("45");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(phone).toContainText(/45\s€/);
  await expect(phone).toHaveAttribute("data-status", "active");
  await page.goto("/app");
  await expect(page.getByTestId("value-found")).toContainText(/27\s€ confirmado por ti/);
});

test("with to-dos left, home never says there is nothing pending", async ({ page }) => {
  await startDemo(page);
  await page.goto("/app/mortgage");
  await page.getByTestId("start-mortgage_ready_90").click();
  await page.waitForURL("**/app/missions/**");
  // The whole plan can be read before deciding on it.
  await expect(page.getByTestId("reject")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("mission-result")).toContainText("Todavía no");
  await expect(page.getByTestId("plan-weeks").locator("> li")).not.toHaveCount(0);
  await page.getByTestId("reject").click();
  await expect(page.locator("[data-mission-status=completed]")).toBeVisible({ timeout: 20_000 });

  await page.goto("/app");
  await expect(page.getByTestId("next-step")).toHaveAttribute("data-step-kind", "cut_spending");
  await page.getByTestId("next-step").getByRole("button").click();
  await page.getByTestId("approve").click({ timeout: 30_000 });
  await expect(page.getByTestId("next-step")).toHaveAttribute("data-step-kind", "todos", { timeout: 20_000 });
  await expect(page.getByTestId("next-step")).toContainText("Tienes 5 tareas por hacer");

  // Dropping a to-do puts its bill back to normal and counts nothing as saved.
  await page.getByTestId("task-board").locator("li").filter({ hasText: "HBO Max" }).getByTestId("todo-drop").click();
  await expect(page.getByTestId("next-step")).toContainText("Tienes 4 tareas por hacer");
  // Dropped isn't done: it's gone from the board, not under "Hecho".
  await expect(page.getByTestId("task-board")).not.toContainText("HBO Max");
  await page.goto("/app/savings");
  await expect(page.locator('[data-cost="HBO Max"]')).toHaveAttribute("data-status", "active");
  // Deleting a bill closes its to-do too, so home never gets stuck on it.
  await page.locator('[data-cost="Disney+"]').getByRole("button", { name: /Eliminar|Borrar/ }).click();
  await expect(page.locator('[data-cost="Disney+"]')).toHaveCount(0);
  await page.goto("/app");
  await expect(page.getByTestId("next-step")).toContainText("Tienes 3 tareas por hacer");
  await expect(page.getByTestId("value-found")).toContainText(/0\s€ confirmado por ti/);
});

test("paused agents can be resumed from the top of home", async ({ page }) => {
  await startDemo(page);
  await page.getByTestId("pause-all").click();
  await expect(page.getByTestId("next-step")).toHaveAttribute("data-step-kind", "resume");
  await page.getByTestId("resume-agents").click();
  await expect(page.getByTestId("next-step")).toHaveAttribute("data-step-kind", "start_plan");
  await expect(page.getByTestId("pause-panel")).toHaveAttribute("data-paused", "false");
});

test("a mission stopped by a permission says so, and leads to it", async ({ page }) => {
  await startDemo(page);
  await page.goto("/app/settings");
  await page.getByTestId("agent-savings").locator("summary").click();
  await page.getByTestId("perm-savings-propose_actions").click();
  await expect(page.getByTestId("perm-savings-propose_actions")).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("perm-savings-propose_actions")).toHaveAttribute("aria-busy", "false"); // Saved.
  await page.goto("/app");
  await page.getByTestId("start-cut_spending").click();
  await expect(page.getByTestId("next-step")).toHaveAttribute("data-step-kind", "blocked", { timeout: 30_000 });
  await page.getByTestId("next-step").getByRole("link").click();
  await page.waitForURL("**/app/settings#agentes");
  // The agent with a permission off is already open; the others aren't.
  await expect(page.getByTestId("perm-savings-propose_actions")).toBeVisible();
  await expect(page.getByTestId("agent-savings")).toContainText("1 de 2 permisos activos");
  await expect(page.getByTestId("perm-mortgage-propose_actions")).toBeHidden();
});

test("agent permissions live in Settings, one tap from home", async ({ page }) => {
  await startDemo(page);
  await page.getByRole("link", { name: "Elegir qué puede hacer cada agente" }).click();
  await page.waitForURL("**/app/settings#agentes");
  await page.getByTestId("agent-savings").locator("summary").click();
  const toggle = page.getByTestId("perm-savings-propose_actions");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(toggle).toHaveAttribute("aria-busy", "false"); // Saved.
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
});

test("a permission that couldn't be saved goes back to what it really is", async ({ page }) => {
  await startDemo(page);
  await page.goto("/app/settings");
  await page.getByTestId("agent-savings").locator("summary").click();
  const toggle = page.getByTestId("perm-savings-propose_actions");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  const saves = (url: URL) => url.pathname === "/app/settings";
  await page.route(saves, (route) => (route.request().method() === "POST" ? route.abort() : route.fallback()));
  await toggle.click();
  await expect(page.getByText("confirmar el cambio", { exact: false })).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.unroute(saves);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText("confirmar el cambio", { exact: false })).toHaveCount(0);
  await expect(toggle).toHaveAttribute("aria-busy", "false");
});

test("when the answer to a saved permission gets lost, the switch shows what's in force and the message says so", async ({ page }) => {
  await startDemo(page);
  await page.goto("/app/settings");
  await page.getByTestId("agent-savings").locator("summary").click();
  const toggle = page.getByTestId("perm-savings-propose_actions");
  await page.route(
    (url) => url.pathname === "/app/settings",
    async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await route.fetch(); // Saved on the server…
      await route.abort(); // …but the phone never hears about it.
    },
  );
  await toggle.click();
  await expect(page.getByText("Aquí ves lo que está guardado", { exact: false })).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
});
