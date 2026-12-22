import { createClient } from "@supabase/supabase-js";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { startDemo } from "./helpers";

const service = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

/** Approves the demo user's 90-day plan and returns its mission id. */
async function approvePlan(page: Page) {
  await page.goto("/app/mortgage");
  await page.getByTestId("start-mortgage_ready_90").click();
  await page.waitForURL("**/app/missions/**");
  await page.getByTestId("approve").click({ timeout: 30_000 });
  await expect(page.getByTestId("plan-progress")).toBeVisible({ timeout: 20_000 });
  return page.url().split("/").pop()!;
}

/** As if the plan had been approved `days` ago. */
async function moveStart(missionId: string, days: number) {
  const db = service();
  const { data } = await db.from("missions").select("result").eq("id", missionId).single();
  const startedOn = new Date(Date.parse(`${data!.result.startedOn}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
  const { error } = await db.from("missions").update({ result: { ...data!.result, startedOn } }).eq("id", missionId);
  expect(error).toBeNull();
}

// D39
test("an approved plan shows this week, and the user's tasks can be ticked and unticked", async ({ page }) => {
  await startDemo(page);
  const missionId = await approvePlan(page);
  await expect(page.getByText("Plan en marcha")).toBeVisible();

  // Home leads with the week's task, and following the plan replaces starting it again.
  await page.goto("/app");
  await expect(page.getByTestId("next-step")).toHaveAttribute("data-step-kind", "plan_task");
  await expect(page.getByTestId("next-step")).toContainText("Revisa y confirma los datos");
  await expect(page.getByTestId("plan-status")).toContainText("Semana 1 de 13");
  await expect(page.getByTestId("start-mortgage_ready_90")).toHaveCount(0);
  await page.getByTestId("plan-status").click();

  await page.waitForURL("**/app/mortgage");
  const plan = page.getByTestId("plan-progress");
  await expect(plan).toHaveAttribute("data-week", "1");
  const now = page.getByTestId("plan-now");
  const confirm = now.locator("[data-plan-task=confirmPassport]");
  await expect(confirm).toHaveAttribute("data-state", "now");
  // Demo visitors can't upload, so the plan doesn't ask them to.
  await expect(page.locator("[data-plan-task=uploadDoc]")).toHaveCount(0);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0].target.join(" ")}`)).toEqual([]);

  // Ticked, it stays in sight, and can be undone.
  await confirm.getByRole("checkbox").click();
  await expect(confirm).toHaveAttribute("data-state", "done");
  await expect(plan).toContainText("1 de ");
  await expect(plan).toContainText("Esta semana no te queda nada por hacer");
  await confirm.getByRole("checkbox").click();
  await expect(confirm).toHaveAttribute("data-state", "now");

  // Two weeks later, what's undone is late and comes first.
  await moveStart(missionId, 8);
  await page.goto("/app/mortgage");
  await expect(plan).toHaveAttribute("data-week", "2");
  await expect(now.locator("li").first()).toHaveAttribute("data-plan-task", "confirmPassport");
  await expect(now.locator("li").first()).toContainText("Era de la semana 1");
  await expect(now.locator("[data-plan-task=requestCirbe]").getByRole("link")).toHaveAttribute("href", /^https:\/\/clientebancario\.bde\.es\//);

  // From home, a task that happens elsewhere is ticked right there.
  await page.goto("/app");
  await expect(page.getByTestId("next-step")).toContainText("Era de la semana 1");
  await page.getByTestId("next-task-done").click();
  await expect(page.getByTestId("next-step")).toContainText("CIRBE");
  await page.goto("/app/audit");
  await expect(page.getByText("Hiciste una tarea del plan: Revisa y confirma los datos de tu Pasaporte").first()).toBeVisible();

  // After 13 weeks, the plan says so and offers to check again.
  await moveStart(missionId, 84);
  await page.goto("/app/mortgage");
  await expect(plan).toHaveAttribute("data-finished", "true");
  await expect(plan).toContainText("Lo que quedó pendiente");
  await expect(plan.getByTestId("start-mortgage_ready_90")).toBeVisible();
  await page.goto("/app");
  await expect(page.getByTestId("next-step")).toHaveAttribute("data-step-kind", "start_plan");
});

test("nobody can tick someone else's plan task, or an agent's", async ({ page, browser }) => {
  await startDemo(page);
  const victim = await approvePlan(page);
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `10.251.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });
  const attacker = await context.newPage();
  await startDemo(attacker);
  const own = await approvePlan(attacker);

  const taskId = async (mission: string, owner: "you" | "agent") => {
    const { data } = await service().from("agent_tasks").select("id").eq("mission_id", mission).like("title_key", "plan.%").eq("params->>owner", owner).limit(1).single();
    return data!.id as string;
  };
  await attacker.goto("/app/mortgage");
  // The app's own request, with another task's id in it.
  for (const target of [await taskId(victim, "you"), await taskId(own, "agent")]) {
    await attacker.route("**/app/mortgage", async (route) => {
      const body = route.request().postData();
      if (route.request().method() !== "POST" || !body) return route.continue();
      await route.continue({ postData: body.replace(/"id":"[0-9a-f-]{36}"/, `"id":"${target}"`) });
    });
    const sent = attacker.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/app/mortgage"));
    await attacker.getByTestId("plan-now").getByRole("checkbox").first().click();
    expect((await sent).status()).toBe(200);
    const { data } = await service().from("agent_tasks").select("status").eq("id", target).single();
    expect(data!.status).toBe("queued");
    await attacker.unroute("**/app/mortgage");
  }
  await context.close();
});
