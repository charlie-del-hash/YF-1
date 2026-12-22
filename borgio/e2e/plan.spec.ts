import { createClient } from "@supabase/supabase-js";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { E2E_CRON_SECRET } from "./constants";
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

  // Ticked by its text, it stays in sight, and can be undone.
  await confirm.getByText("Revisa y confirma los datos").click();
  await expect(confirm).toHaveAttribute("data-state", "done");
  await expect(plan).toContainText("Has hecho 1 de tus");
  await expect(plan).toContainText("Esta semana no te queda nada por hacer");
  await confirm.getByRole("checkbox").click();
  await expect(confirm).toHaveAttribute("data-state", "now");

  // The next week, the Savings agent looks for cuts as planned, and asks first.
  await moveStart(missionId, 8);
  await page.goto("/app");
  await expect(page.getByTestId("approval-item")).toContainText("Recortar gastos", { timeout: 30_000 });
  await page.getByTestId("approval-item").getByTestId("reject").click();
  await expect(page.getByTestId("next-step")).toHaveAttribute("data-step-kind", "plan_task", { timeout: 20_000 });

  // What's undone is late and comes first.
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
  // The next task has taken its place, so a tick by mistake can be undone.
  await page.getByTestId("task-undo").getByRole("button").click();
  await expect(page.getByTestId("next-step")).toContainText("Revisa y confirma los datos");
  await expect(page.getByTestId("task-undo")).toHaveCount(0);
  await page.getByTestId("next-task-done").click();
  await expect(page.getByTestId("next-step")).toContainText("CIRBE");
  // Something that isn't for them is skipped, not claimed as done.
  await page.getByTestId("next-task-skip").click();
  await expect(page.getByTestId("next-step")).toContainText("Programa una transferencia automática de 360");
  await page.goto("/app/mortgage");
  await expect(now.locator("[data-plan-task=requestCirbe]")).toHaveAttribute("data-state", "skipped");
  await now.getByTestId("plan-unskip").click();
  await expect(now.locator("[data-plan-task=requestCirbe]")).toHaveAttribute("data-state", "now");
  await page.goto("/app/audit");
  await expect(page.getByText("Hiciste una tarea del plan: Revisa y confirma los datos de tu Pasaporte").first()).toBeVisible();

  // After 13 weeks, the plan says so and offers to check again.
  await moveStart(missionId, 84);
  await page.goto("/app/mortgage");
  await expect(plan).toHaveAttribute("data-finished", "true");
  await expect(plan).toContainText("Lo que quedó pendiente");
  await expect(plan.getByTestId("start-mortgage_ready_90")).toBeVisible();
  await page.goto("/app");
  await expect(page.getByTestId("next-step")).toHaveAttribute("data-step-kind", "plan_finished");
});

test("nobody can tick someone else's plan task, an agent's, or one that follows the data", async ({ page, browser }) => {
  await startDemo(page);
  const victim = await approvePlan(page);
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `10.251.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });
  const attacker = await context.newPage();
  await startDemo(attacker);
  const own = await approvePlan(attacker);

  const db = service();
  const task = async (mission: string, match: Record<string, string>) => {
    const { data } = await db.from("agent_tasks").select("id").eq("mission_id", mission).match(match).limit(1).single();
    return data!.id as string;
  };
  const status = async (id: string) => (await db.from("agent_tasks").select("status").eq("id", id).single()).data!.status;
  const mine = await task(own, { title_key: "plan.confirmPassport" });
  const targets = [await task(victim, { title_key: "plan.confirmPassport" }), await task(own, { title_key: "plan.finalCheck" }), await task(own, { title_key: "plan.uploadDoc" })];

  await attacker.goto("/app/mortgage");
  // The app's own request, with another task's id in it.
  for (const target of targets) {
    let swapped = "";
    await attacker.route("**/app/mortgage", async (route) => {
      const body = route.request().postData();
      if (route.request().method() !== "POST" || !body) return route.continue();
      swapped = body.replace(mine, target);
      await route.continue({ postData: swapped });
    });
    const sent = attacker.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/app/mortgage"));
    await attacker.getByTestId("plan-now").locator("[data-plan-task=confirmPassport]").getByRole("checkbox").click();
    expect((await sent).status()).toBe(200);
    expect(swapped).toContain(target);
    expect(swapped).not.toContain(mine);
    expect(await status(target)).toBe("queued");
    expect(await status(mine)).toBe("queued"); // the request really was about the other task
    await expect(attacker.getByTestId("plan-now").getByRole("alert")).toBeVisible();
    await expect(attacker.getByTestId("plan-now").locator("[data-plan-task=confirmPassport]").getByRole("checkbox")).not.toBeChecked();
    await attacker.unroute("**/app/mortgage");
  }
  // Without the swap, the same click works.
  await attacker.getByTestId("plan-now").locator("[data-plan-task=confirmPassport]").getByRole("checkbox").click();
  await expect.poll(() => status(mine)).toBe("done");
  await context.close();
});

test("a plan approved before tasks had dates keeps its static view", async ({ page }) => {
  await startDemo(page);
  const missionId = await approvePlan(page);
  const db = service();
  const { data } = await db.from("missions").select("result").eq("id", missionId).single();
  const { startedOn: _gone, ...result } = data!.result;
  expect((await db.from("missions").update({ result }).eq("id", missionId)).error).toBeNull();
  await page.goto("/app/mortgage");
  await expect(page.getByTestId("plan-weeks")).toBeVisible();
  await expect(page.getByTestId("plan-progress")).toHaveCount(0);
  await page.goto("/app");
  await expect(page.getByTestId("next-step")).not.toHaveAttribute("data-step-kind", "plan_task");
});

// D40
test("agents do their part of the plan, and the daily cron posts one check-in a week", async ({ page, request }) => {
  test.slow();
  await startDemo(page);
  const missionId = await approvePlan(page);
  // Week 1: the Documents agent does its task as soon as someone opens the plan.
  const news = page.getByTestId("plan-news");
  await expect(news.locator("[data-plan-task=trackDocs]")).toContainText("Te faltan 4 documentos", { timeout: 15_000 });

  // Three weeks later, with nobody in the app and a savings figure from long ago.
  await moveStart(missionId, 21);
  const userId: string = (await (await page.request.get("/api/export")).json()).account.id;
  const db = service();
  const { data } = await db.from("financial_passports").select("fields").eq("user_id", userId).single();
  const old = { ...data!.fields, "accounts.liquid_savings": { ...data!.fields["accounts.liquid_savings"], as_of: "2026-01-15" } };
  expect((await db.from("financial_passports").update({ fields: old }).eq("user_id", userId)).error).toBeNull();
  const cron = async () => {
    const res = await request.get("/api/cron/daily", { headers: { authorization: `Bearer ${E2E_CRON_SECRET}` } });
    expect(res.status()).toBe(200);
    return (await res.json()).agents;
  };
  expect(await cron()).toMatchObject({ failed: 0, left: 0 });
  await cron();

  await page.goto("/app/chat");
  const checkin = page.getByTestId("chat-thread").locator("li").filter({ hasText: "Semana 4 de 13" });
  await expect(checkin).toHaveCount(1); // two crons, one message
  await expect(checkin).toContainText("Agente Ahorro: El último dato de tus ahorros es del 15 ene 2026");
  await expect(checkin).toContainText("Lo siguiente es: Revisa y confirma los datos de tu Pasaporte");
  // The search for cuts ran to its proposal, and nothing was decided for them.
  await expect(page.getByTestId("chat-approval").getByTestId("approve")).toBeVisible();

  // The savings agent waits for one figure. Given, it goes on.
  await checkin.getByTestId("chat-open-plan").click();
  await page.waitForURL("**/app/mortgage");
  await page.getByTestId("plan-now").locator("[data-plan-task=checkSavings]").getByRole("link").click();
  await page.waitForURL("**/app/passport#datos-accounts");
  await page.getByTestId("edit-accounts.liquid_savings").click();
  await page.getByRole("dialog").getByRole("textbox").fill("61.400");
  await page.getByRole("dialog").getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByTestId("value-accounts.liquid_savings")).toContainText("61.400");
  await page.goto("/app/mortgage");
  await expect(news.locator("[data-plan-task=checkSavings]")).toContainText(/Llevas 500\s€ más que al empezar el plan \(dato del .+\)\. Vas al día\./, { timeout: 15_000 });
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0].target.join(" ")}`)).toEqual([]);
});

test("the chat says how the plan is going and what's next", async ({ page }) => {
  await startDemo(page);
  const ask = async (text: string) => {
    await page.getByTestId("chat-input").fill(text);
    await page.getByTestId("chat-send").click();
    await expect(page.getByTestId("chat-thread").locator("li[data-sender=user]").last()).toContainText(text);
    return page.getByTestId("chat-thread").locator("li[data-sender=agent]").last();
  };
  await page.goto("/app/chat");
  await expect(await ask("¿Cómo voy?")).toContainText("Todavía no tienes un plan de 90 días en marcha.");
  await approvePlan(page);
  await expect(page.getByTestId("plan-news")).toBeVisible({ timeout: 15_000 });
  await page.goto("/app/chat");
  await expect(await ask("¿Cómo va mi plan de 90 días?")).toContainText("Semana 1 de 13. Has hecho 0 de tus");
  const next = await ask("¿Qué hago ahora?");
  await expect(next).toContainText("Revisa y confirma los datos de tu Pasaporte");
  await next.getByTestId("chat-open-home").click();
  await expect(page.getByTestId("next-step")).toContainText("Revisa y confirma los datos de tu Pasaporte");
});
