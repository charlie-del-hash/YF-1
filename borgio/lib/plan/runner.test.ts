import { describe, expect, it } from "vitest";
import { decide, runUntilSettled, startMission } from "@/lib/agents/engine";
import type { EngineData, JsonObject } from "@/lib/agents/types";
import { DEFAULT_ASSUMPTIONS } from "@/lib/calculators/assumptions";
import { mortgageReadiness } from "@/lib/calculators/readiness";
import { LUCIA_GOALS, LUCIA_RECURRING_COSTS, luciaPassportAsOf } from "@/lib/demo/lucia";
import { getMessages } from "@/lib/i18n";
import { MemoryStore } from "@/lib/store/memory";
import { agentResultText } from "./agent-tasks";
import { planToday, postCheckin, runPlanTasks } from "./runner";
import { addDays } from "./state";

const USER = "11111111-1111-4111-8111-111111111111";
const START = "2026-12-22";
const eur = (n: number) => Math.round(n * 100);

function data(over: Partial<EngineData> = {}): EngineData {
  return {
    locale: "es",
    isDemo: false,
    paused: false,
    permissions: {},
    passport: luciaPassportAsOf(new Date(`${START}T09:00:00Z`)),
    documentTypes: ["payslip"],
    recurringCosts: LUCIA_RECURRING_COSTS.map((c, i) => ({ id: `cost-${i}`, name: c.name, category: c.category, amountCents: c.amount_cents, frequency: c.frequency, essential: c.essential, status: "active" as const })),
    goals: LUCIA_GOALS.map((g, i) => ({ id: `goal-${i}`, kind: g.kind, name: g.name_es, targetCents: g.target_cents, savedCents: g.saved_cents, monthlyContributionCents: g.monthly_contribution_cents })),
    approvedCutsMonthlyCents: 0,
    ...over,
  };
}

/** Someone with an approved plan, and a clock to move. Day 0 is the day of the approval. */
async function withPlan(over: Partial<EngineData> = {}) {
  let today = START;
  const now = () => new Date(`${today}T09:00:00Z`);
  const store = new MemoryStore(USER, data(over), now);
  const deps = { store, now };
  const m = await startMission(deps, USER, "mortgage_ready_90", {}, "mission_control");
  await runUntilSettled(deps, USER, m.id);
  await decide(deps, USER, [...store.approvals.keys()][0], "approved", "mission_control");
  await runUntilSettled(deps, USER, m.id);
  const save = (euros: number) => {
    store.data.passport["accounts.liquid_savings"] = { ...store.data.passport["accounts.liquid_savings"]!, value: eur(euros), as_of: today };
  };
  return {
    store,
    deps,
    missionId: m.id,
    save,
    day: (n: number) => (today = addDays(START, n)),
    run: () => runPlanTasks(deps, USER),
    task: (key: string, week?: number) => store.tasks.find((t) => t.titleKey === `plan.${key}` && (week === undefined || t.params.week === week))!,
    result: (key: string, week?: number) => (store.tasks.find((t) => t.titleKey === `plan.${key}` && (week === undefined || t.params.week === week))!.params.result ?? null) as JsonObject | null,
    done: () => store.auditLog.filter((a) => a.event === "plan.agent_done").map((a) => `${a.details!.task}@${a.details!.week}`),
    checkins: () => store.chat.filter((c) => c.card?.type === "open"),
  };
}

describe("the agents' part of the plan", () => {
  it("runs every task once, on its week, over the 13 weeks", async () => {
    const p = await withPlan();
    const doneOn = new Map<string, number>();
    for (let d = 0; d <= 100; d++) {
      p.day(d);
      if (d === 20) p.save(67_860);
      if (d === 48) p.save(68_000);
      if (d === 80) p.save(69_000);
      // The cron and an open screen at the same moment, then the cron again.
      await Promise.all([p.run(), p.run()]);
      await p.run();
      await postCheckin(p.deps, USER);
      await postCheckin(p.deps, USER);
      for (const t of p.done()) if (!doneOn.has(t)) doneOn.set(t, d);
    }
    expect(p.done()).toHaveLength(new Set(p.done()).size);
    expect(Object.fromEntries(doneOn)).toEqual({
      "plan.trackDocs@1": 0,
      "plan.runCutSpending@2": 7,
      "plan.checkSavings@4": 21,
      "plan.compareRates@5": 28,
      "plan.reviewInsurance@6": 35,
      "plan.checkSavings@8": 49,
      "plan.prepareSummary@9": 56,
      "plan.checkSavings@12": 80,
      "plan.finalCheck@13": 84,
    });
    expect(p.store.tasks.filter((t) => t.params.owner === "agent").every((t) => t.status === "done")).toBe(true);
    // One mission to look for cuts, which asks for its own approval.
    expect([...p.store.missions.values()].filter((m) => m.kind === "cut_spending")).toHaveLength(1);
    // Weeks 2 to 13, and the one that says it's over.
    expect(p.checkins()).toHaveLength(13);
    expect(p.checkins()[0].body).toMatch(/^Semana 2 de 13/);
    expect(p.checkins().at(-1)!.body).toMatch(/^Las 13 semanas de tu plan han terminado/);
  });

  it("compares savings with where the plan started", async () => {
    const p = await withPlan();
    const m = getMessages("es");
    p.day(21);
    p.save(67_860);
    await p.run();
    expect(p.result("checkSavings", 4)).toMatchObject({ outcome: "savings_ok", savedCents: eur(360) });
    p.day(49);
    p.save(67_900);
    await p.run();
    expect(p.result("checkSavings", 8)).toMatchObject({ outcome: "savings_behind", savedCents: eur(400), targetCents: eur(720), missingCents: eur(320) });
    expect(agentResultText(p.result("checkSavings", 8)!, m, "es")).toMatch(/400\s€.*720\s€.*320\s€/);
    p.day(77);
    p.save(66_500);
    await p.run();
    expect(p.result("checkSavings", 12)).toMatchObject({ outcome: "savings_down", downCents: eur(1_000) });
  });

  it("asks for today's savings instead of judging an old figure, and says it once", async () => {
    const p = await withPlan();
    p.day(21);
    await p.run();
    expect(p.task("checkSavings", 4).status).toBe("waiting");
    expect(p.result("checkSavings", 4)).toMatchObject({ need: "savings", asOf: expect.stringMatching(/^2026-12/) });
    for (const d of [22, 23, 24]) {
      p.day(d);
      expect((await p.run()).changed).toBe(0);
    }
    expect(p.store.auditLog.filter((a) => a.event === "plan.agent_waiting")).toHaveLength(1);
    p.save(68_000);
    expect((await p.run()).changed).toBe(1);
    expect(p.task("checkSavings", 4).status).toBe("done");
  });

  it("does nothing while paused, then catches up without repeating a savings check", async () => {
    const p = await withPlan();
    p.store.data.paused = true;
    for (const d of [0, 10, 55]) {
      p.day(d);
      expect(await p.run()).toMatchObject({ paused: true, changed: 0 });
      expect(await postCheckin(p.deps, USER)).toBe(false);
    }
    expect(p.done()).toEqual([]);
    p.store.data.paused = false;
    p.save(68_300);
    await p.run();
    expect(p.result("checkSavings", 4)).toMatchObject({ outcome: "superseded" });
    expect(p.result("checkSavings", 8)).toMatchObject({ outcome: "savings_ok" });
    expect(p.done()).not.toContain("plan.checkSavings@4");
  });

  it("respects each agent's permissions, and goes on when they change", async () => {
    const p = await withPlan();
    p.store.data.permissions = { mortgage: { read_passport: false }, savings: { propose_actions: false } };
    p.day(30);
    p.save(68_000);
    await p.run();
    expect(p.result("compareRates")).toMatchObject({ need: "permission", capability: "read_passport" });
    expect(p.result("runCutSpending")).toMatchObject({ need: "permission", capability: "propose_actions" });
    expect([...p.store.missions.values()].some((m) => m.kind === "cut_spending")).toBe(false);
    expect(p.task("checkSavings", 4).status).toBe("done"); // another permission
    p.store.data.permissions = {};
    await p.run();
    expect(p.task("compareRates").status).toBe("done");
    expect(p.task("runCutSpending").status).toBe("done");
  });

  it("doesn't start a second search for cuts, not even after a crash half-way", async () => {
    const p = await withPlan();
    await startMission(p.deps, USER, "cut_spending", { targetMonthlyCents: eur(150) }, "chat");
    p.day(7);
    const task = p.task("runCutSpending");
    task.status = "in_progress";
    task.updatedAt = p.deps.now().toISOString();
    expect((await p.run()).startedMissions).toEqual([]);
    expect(p.task("runCutSpending").status).toBe("in_progress"); // someone may still be on it
    p.day(8);
    await p.run();
    expect(p.result("runCutSpending")).toMatchObject({ outcome: "cuts_exist" });
    expect([...p.store.missions.values()].filter((m) => m.kind === "cut_spending")).toHaveLength(1);
  });

  it("ends with a check that says what the calculator says", async () => {
    const p = await withPlan();
    p.day(84);
    p.save(75_000);
    await p.run();
    const r = mortgageReadiness({ fields: p.store.data.passport, documentTypes: ["payslip"], emergencyReserveCents: eur(3_000), assumptions: DEFAULT_ASSUMPTIONS });
    expect(p.result("finalCheck")).toMatchObject({ outcome: `final_${r.verdict}`, score: r.score, priceCents: eur(220_000), startScore: 59 });
    const text = agentResultText(p.result("finalCheck")!, getMessages("es"), "es");
    expect(text).toContain(`${r.score}/100`);
    expect(text).toContain("59/100");
  });

  it("leaves out tasks the user skipped, and plans that aren't running", async () => {
    const p = await withPlan();
    Object.assign(p.task("trackDocs"), { status: "done", params: { ...p.task("trackDocs").params, skipped: true } });
    expect((await p.run()).changed).toBe(0);
    const none = new MemoryStore(USER, data());
    expect(await runPlanTasks({ store: none }, USER)).toEqual({ paused: false, changed: 0, startedMissions: [] });
    expect(await postCheckin({ store: none }, USER)).toBe(false);
  });
});

describe("the weekly check-in", () => {
  it("says where the plan is, what the agents found, what they need and what's next", async () => {
    const p = await withPlan();
    p.day(21);
    await p.run();
    await postCheckin(p.deps, USER);
    const [msg] = p.checkins();
    expect(msg).toMatchObject({ agent: "coordinator", card: { type: "open", screen: "plan" } });
    expect(msg.body).toMatch(/^Semana 4 de 13\. Has hecho 0 de tus \d+ tareas\./);
    expect(msg.body).toContain("Agente Documentos: Te faltan 4 documentos");
    expect(msg.body).toContain("Agente Ahorro: El último dato de tus ahorros es del");
    expect(msg.body).toContain("Lo siguiente es: Revisa y confirma los datos de tu Pasaporte");
    expect(msg.body).not.toMatch(/undefined|NaN|\{|\}/);
  });

  it("speaks the user's language and starts in week 2", async () => {
    const p = await withPlan({ locale: "en" });
    await p.run();
    expect(await postCheckin(p.deps, USER)).toBe(false);
    p.day(7);
    await p.run();
    expect(await postCheckin(p.deps, USER)).toBe(true);
    expect(p.checkins()[0].body).toMatch(/^Week 2 of 13\. You've done 0 of your/);
  });

  it("reads the same plan the screens show", async () => {
    const p = await withPlan();
    p.day(10);
    await p.run();
    const today = (await planToday(p.deps, USER, p.store.data))!;
    expect(today.view.week).toBe(2);
    expect(today.view.news.map((i) => i.key)).toEqual(["trackDocs", "runCutSpending"]);
    expect(today.view.agentsDue).toBe(false);
  });

  it("doesn't list a document as missing once it's uploaded", async () => {
    const p = await withPlan();
    await p.run();
    const found = async () => agentResultText((await planToday(p.deps, USER, p.store.data))!.view.news[0].result!, getMessages("es"), "es");
    expect(await found()).toContain("Te faltan 4 documentos: DNI o NIE");
    p.store.data.documentTypes.push("id_document");
    expect(await found()).toMatch(/^Te faltan 3 documentos: (?!DNI)/);
    p.store.data.documentTypes.push("tax_return", "work_history", "bank_statement");
    expect(await found()).toBe("Tienes todos los documentos de la lista.");
  });
});
