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
import { planSummary } from "./summary";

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
    spendingCapped: false,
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
      if (d === 20) p.save(61_260);
      if (d === 48) p.save(61_400);
      if (d === 80) p.save(62_400);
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
    // Each result is told once.
    expect(p.checkins().filter((c) => /No se ha enviado a nadie/.test(c.body))).toHaveLength(1);
  });

  it("compares savings with where the plan started, and with the day of the figure", async () => {
    const p = await withPlan();
    const m = getMessages("es");
    const text = (week: number) => agentResultText(p.result("checkSavings", week)!, m, "es");
    // 360 € a month, evenly: 248 € on day 21. That's on track.
    p.day(21);
    p.save(61_148);
    await p.run();
    expect(p.result("checkSavings", 4)).toMatchObject({ outcome: "savings_ok", savedCents: eur(248), expectedCents: eur(240), asOf: addDays(START, 21) });
    // The figure is from day 40, when an even pace gives 473 €, not from day 49.
    p.day(40);
    p.save(61_300);
    p.day(49);
    await p.run();
    expect(p.result("checkSavings", 8)).toMatchObject({ outcome: "savings_behind", savedCents: eur(400), monthlyCents: eur(360), expectedCents: eur(470) });
    expect(text(8)).toMatch(/^Llevas 400\s€ más que al empezar el plan \(dato del 31 ene 2027\)\. A 360\s€ al mes, para esa fecha serían unos 470\s€\. Si la transferencia/);
    p.day(77);
    p.save(59_900);
    await p.run();
    expect(p.result("checkSavings", 12)).toMatchObject({ outcome: "savings_down", downCents: eur(1_000) });
    expect(text(12)).toMatch(/^Tienes 1\.000\s€ menos/);
    // One transfer still to go out doesn't explain two months without saving.
    const same = { outcome: "savings_same", asOf: START, monthlyCents: eur(360), expectedCents: eur(570) };
    expect(agentResultText(same, m, "es")).not.toMatch(/normal/);
    expect(agentResultText({ ...same, expectedCents: eur(240) }, m, "es")).toMatch(/es normal\.$/);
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
    p.save(61_400);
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
    p.save(61_700);
    await p.run();
    expect(p.result("checkSavings", 4)).toMatchObject({ outcome: "superseded" });
    expect(p.result("checkSavings", 8)).toMatchObject({ outcome: "savings_ok" });
    expect(p.done()).not.toContain("plan.checkSavings@4");
  });

  it("respects each agent's permissions, and goes on when they change", async () => {
    const p = await withPlan();
    p.store.data.permissions = { mortgage: { read_passport: false }, savings: { propose_actions: false } };
    p.day(30);
    p.save(61_400);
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

  it("at the end, asks for the savings figure once, and skipping it doesn't bring up another request", async () => {
    const p = await withPlan();
    p.day(84); // Week 13, with the figure from day 0.
    await p.run();
    const waiting = p.store.tasks.filter((t) => t.status === "waiting" && (t.params.result as { need?: string }).need === "savings");
    expect(waiting.map((t) => t.titleKey)).toEqual(["plan.finalCheck"]);

    // Skipped by the user: nobody asks again.
    const final = p.task("finalCheck");
    Object.assign(final, { status: "done", params: { ...final.params, skipped: true } });
    p.day(86);
    expect((await p.run()).changed).toBe(0);
    expect((await planToday(p.deps, USER, p.store.data))!.view.waiting).toEqual([]);
  });

  it("keeps the savings check when the final check isn't allowed to run", async () => {
    const p = await withPlan();
    p.store.data.permissions = { mortgage: { read_passport: false } };
    p.day(84);
    await p.run();
    expect(p.result("finalCheck")).toMatchObject({ need: "permission" });
    const waiting = p.store.tasks.filter((t) => t.titleKey === "plan.checkSavings" && t.status === "waiting");
    expect(waiting).toHaveLength(1);
    p.save(62_400);
    await p.run();
    expect(waiting[0].status).toBe("done");
    expect((waiting[0].params.result as JsonObject).outcome).toBe("savings_ok");
  });

  it("after a long pause, the check-in has the latest three results and says there are more", async () => {
    const p = await withPlan();
    p.day(75);
    p.save(62_400);
    await p.run();
    const { view } = (await planToday(p.deps, USER, p.store.data))!;
    expect(view.news.length).toBeGreaterThan(3);
    await postCheckin(p.deps, USER);
    // The folded ones are the oldest, whatever week they belonged to.
    const checked = view.news.find((i) => i.key === "checkSavings")!;
    checked.result = { ...checked.result!, on: "2020-01-01" };
    expect(planSummary(view, getMessages("es"), "es")).not.toContain("Llevas ");
    const news = p.checkins()[0].body.split("\n\n").find((x) => x.startsWith("Esto han hecho"))!;
    expect(news.match(/^• /gm)).toHaveLength(4);
    expect(news).toMatch(new RegExp(`• Y (un resultado|${view.news.length - 3} resultados) más, en tu plan\\.$`));
  });

  it("asks for spending nobody has given, instead of taking it as 0 €", async () => {
    const p = await withPlan();
    p.store.data.recurringCosts = [];
    delete p.store.data.passport["expenses.discretionary_monthly"];
    p.day(30);
    await p.run();
    expect(p.task("runCutSpending").status).toBe("waiting");
    expect(p.result("runCutSpending")).toMatchObject({ need: "costs" });
  });

  it("takes 0 € of spending as an answer, instead of waiting for bills that don't exist", async () => {
    const p = await withPlan();
    p.store.data.recurringCosts = [];
    p.store.data.passport["expenses.discretionary_monthly"]!.value = 0;
    p.day(30);
    await p.run();
    expect(p.task("runCutSpending").status).toBe("done");
    expect(p.result("runCutSpending")).toMatchObject({ outcome: "cuts_none" });
    expect(agentResultText(p.result("runCutSpending")!, getMessages("es"), "es")).toMatch(/no tienes gastos/i);
  });

  it("ends with a check that says what the calculator says", async () => {
    const p = await withPlan();
    p.day(84);
    p.save(60_900);
    await p.run();
    const r = mortgageReadiness({ fields: p.store.data.passport, documentTypes: ["payslip"], emergencyReserveCents: eur(3_000), assumptions: DEFAULT_ASSUMPTIONS });
    expect(r.verdict).toBe("not_yet");
    expect(p.result("finalCheck")).toMatchObject({ outcome: "final_not_yet", score: r.score, priceCents: eur(220_000), startScore: 59 });
    expect(agentResultText(p.result("finalCheck")!, getMessages("es"), "es")).toMatch(
      /^Tu preparación es de 59\/100\. Al empezar el plan era de 59\/100\. .*todavía no es el momento.* Antes te conviene reunir 1\.500\s€ más para la entrada y los gastos, .+ y .+\.$/,
    );
  });

  it("doesn't give a verdict on an old savings figure, and gives it once there's a new one", async () => {
    const p = await withPlan();
    p.day(84);
    await p.run();
    expect(p.result("finalCheck")).toMatchObject({ outcome: "need_savings" });
    // Two agents after the same figure ask once.
    expect((await planToday(p.deps, USER, p.store.data))!.view.waiting).toHaveLength(1);
    p.save(90_000);
    await p.run();
    expect(p.result("finalCheck")).toMatchObject({ outcome: "final_stretch" });
  });

  it.each([
    ["employment.status", "unemployed"],
    ["debts.missed_payments", true],
  ] as const)("never says someone can apply when %s is %s, whatever their savings", async (field, value) => {
    const p = await withPlan();
    p.day(84);
    p.save(200_000);
    p.store.data.passport["debts.monthly_payments"]!.value = 0;
    p.store.data.passport["goals.target_home_price"]!.value = eur(150_000);
    p.store.data.passport[field] = { ...p.store.data.passport[field]!, value };
    await p.run();
    const text = agentResultText(p.result("finalCheck")!, getMessages("es"), "es");
    expect(p.result("finalCheck")).toMatchObject({ outcome: "final_not_yet" });
    expect(text).toMatch(field === "employment.status" ? /demostrar ingresos estables/ : /tener todos tus pagos al día/);
  });

  it("asks what price they're after when there's none and no savings to work one out", async () => {
    const p = await withPlan();
    p.day(84);
    p.save(0);
    delete p.store.data.passport["goals.target_home_price"];
    await p.run();
    expect(p.result("finalCheck")).toMatchObject({ outcome: "need_price" });
  });

  it("asks again after the user skips a waiting task and takes it back", async () => {
    const p = await withPlan();
    p.day(21);
    await p.run();
    // What setPlanTask does: skip, then open again.
    Object.assign(p.task("checkSavings", 4), { status: "queued" });
    await p.run();
    expect(p.task("checkSavings", 4).status).toBe("waiting");
    expect((await planToday(p.deps, USER, p.store.data))!.view.waiting.map((i) => i.key)).toEqual(["checkSavings"]);
  });

  it("leaves a search for cuts that's still open from before the plan to finish first", async () => {
    const store = new MemoryStore(USER, data(), () => new Date("2026-12-01T09:00:00Z"));
    const deps = { store, now: () => new Date("2026-12-01T09:00:00Z") };
    const cuts = await startMission(deps, USER, "cut_spending", { targetMonthlyCents: eur(150) }, "chat");
    await runUntilSettled(deps, USER, cuts.id);
    const later = { store, now: () => new Date(`${START}T09:00:00Z`) };
    const plan = await startMission(later, USER, "mortgage_ready_90", {}, "mission_control");
    await runUntilSettled(later, USER, plan.id);
    const approval = [...store.approvals.values()].find((a) => a.missionId === plan.id)!;
    await decide(later, USER, approval.id, "approved", "mission_control");
    await runUntilSettled(later, USER, plan.id);
    const run = await runPlanTasks({ store, now: () => new Date(`${addDays(START, 8)}T09:00:00Z`) }, USER);
    expect(run.startedMissions).toEqual([]);
    expect(store.tasks.find((t) => t.titleKey === "plan.runCutSpending")!.params.result).toMatchObject({ outcome: "cuts_exist" });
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
  it("can word every result, even one stored without its details", () => {
    // Pieces of other results' wording, never stored as a result.
    const variants = ["fix", "finalBefore", "docs_missing_one", "savings_transfer", "final_score", "final_score_since"];
    for (const locale of ["es", "en"] as const) {
      const m = getMessages(locale);
      for (const outcome of [...Object.keys(m.planResults).filter((k) => !variants.includes(k)), "docs_missing", "insurance_gaps", "something_new"]) {
        const text = agentResultText({ outcome }, m, locale);
        expect(text, outcome).not.toMatch(/undefined|NaN|Invalid|\{|\}/);
      }
    }
  });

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
