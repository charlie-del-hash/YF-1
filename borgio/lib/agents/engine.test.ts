import { describe, expect, it } from "vitest";
import { LUCIA_GOALS, LUCIA_RECURRING_COSTS, luciaPassportAsOf } from "@/lib/demo/lucia";
import { MemoryStore } from "@/lib/store/memory";
import { getMessages } from "@/lib/i18n";
import { todayMadrid } from "@/lib/i18n/format";
import { evidenceLine } from "@/lib/missions/present";
import { decide, runUntilSettled, startMission, tick, tickAll } from "./engine";
import type { EngineData, JsonObject } from "./types";

const USER = "11111111-1111-4111-8111-111111111111";
const eur = (n: number) => Math.round(n * 100);

function luciaData(overrides: Partial<EngineData> = {}): EngineData {
  return {
    locale: "es",
    isDemo: true,
    paused: false,
    permissions: {},
    passport: luciaPassportAsOf(new Date("2026-12-19T12:00:00Z")),
    documentTypes: ["payslip"],
    recurringCosts: LUCIA_RECURRING_COSTS.map((c, i) => ({
      id: `cost-${i}`,
      name: c.name,
      category: c.category,
      amountCents: c.amount_cents,
      frequency: c.frequency,
      essential: c.essential,
      status: "active" as const,
    })),
    goals: LUCIA_GOALS.map((g, i) => ({
      id: `goal-${i}`,
      kind: g.kind,
      name: g.name_es,
      targetCents: g.target_cents,
      savedCents: g.saved_cents,
      monthlyContributionCents: g.monthly_contribution_cents,
    })),
    approvedCutsMonthlyCents: 0,
    spendingCapped: false,
    ...overrides,
  };
}

function setup(overrides: Partial<EngineData> = {}) {
  const store = new MemoryStore(USER, luciaData(overrides));
  return { store, deps: { store, now: () => new Date("2026-12-19T12:00:00Z") } };
}

const events = (store: MemoryStore) => store.auditLog.map((a) => a.event);

describe("home_affordability: Can I buy a €220,000 home?", () => {
  it("runs every step visibly, then answers with calculator numbers", async () => {
    const { store, deps } = setup();
    const m = await startMission(deps, USER, "home_affordability", { priceCents: eur(220_000) }, "chat");

    const steps = await store.listSteps(USER, m.id);
    expect(steps.map((s) => s.key)).toEqual(["route", "gather", "cash", "payment", "verdict"]);
    expect(steps.every((s) => s.status === "pending")).toBe(true);

    // One step per tick.
    expect((await tick(deps, USER, m.id)).status).toBe("advanced");
    expect((await store.listSteps(USER, m.id)).filter((s) => s.status === "done")).toHaveLength(1);

    const r = await runUntilSettled(deps, USER, m.id);
    expect(r.status).toBe("completed");
    const result = (await store.getMission(USER, m.id))!.result as JsonObject;
    expect(result).toMatchObject({
      status: "ok",
      verdict: "not_yet",
      priceCents: eur(220_000),
      // 44.000 € of deposit, 13.200 € of tax (Madrid, 6%) and 2.200 € of other costs.
      cashNeededCents: eur(59_400),
      taxCents: eur(13_200),
      otherCostsCents: eur(2_200),
      region: "madrid",
      cashGapCents: eur(1_500),
      monthlyPaymentCents: eur(732.56),
    });

    expect(events(store)).toEqual([
      "mission.started",
      "step.completed",
      "step.completed",
      "step.completed",
      "step.completed",
      "step.completed",
      "mission.completed",
    ]);
    // Evidence carries provenance from the passport.
    const gather = (await store.listSteps(USER, m.id)).find((s) => s.key === "gather")!;
    expect(gather.evidence).toContainEqual(
      expect.objectContaining({ kind: "passport_field", field: "accounts.liquid_savings", confidence: "bank_verified" }),
    );
    // The chat got the kickoff and the verdict, with the real figures.
    expect(store.chat).toHaveLength(2);
    // es-ES (RAE) writes four-digit numbers without a separator: "1500 €".
    expect(store.chat[1].body).toMatch(/1\.?500\s€/);
    expect(store.chat[1].body).toMatch(/732,56\s€/);
    // Every step left a finished task on the board.
    expect(store.tasks.filter((t) => t.missionId === m.id).every((t) => t.status === "done")).toBe(true);
  });

  it("counts the taxes of the region in the Passport, and a flat 10% when there's none", async () => {
    const ask = async (region: string | null) => {
      const passport = luciaPassportAsOf(new Date("2026-12-19T12:00:00Z"));
      if (region) passport["personal.region"]!.value = region;
      else delete passport["personal.region"];
      const { store, deps } = setup({ passport });
      const m = await startMission(deps, USER, "deposit_needed", { priceCents: eur(220_000) }, "chat");
      await runUntilSettled(deps, USER, m.id);
      return { result: (await store.getMission(USER, m.id))!.result as JsonObject, said: store.chat.at(-1)!.body, steps: await store.listSteps(USER, m.id) };
    };
    const cataluna = await ask("cataluna");
    expect(cataluna.result).toMatchObject({ depositCents: eur(44_000), taxCents: eur(22_000), otherCostsCents: eur(2_200), costsCents: eur(24_200), cashNeededCents: eur(68_200) });
    expect(cataluna.said).toMatch(/a su tipo general \(Cataluña\): 22\.000\s€/);
    const lines = cataluna.steps.find((s) => s.key === "cash")!.evidence.map((e) => evidenceLine(e, getMessages("es"), "es"));
    expect(lines).toContainEqual(expect.stringMatching(/^Impuesto de compra \(ITP\), tipo general \(Cataluña\): 22\.000\s€$/));
    expect(lines).toContainEqual(expect.stringMatching(/^Supuesto: parte del precio que financia el banco, 80/));
    // The answer to "can I buy it?" says so too, with or without the money for it.
    const can = async (savings: number, region: string | null) => {
      const passport = luciaPassportAsOf(new Date("2026-12-19T12:00:00Z"));
      passport["accounts.liquid_savings"]!.value = eur(savings);
      if (!region) delete passport["personal.region"];
      const { store, deps } = setup({ passport });
      const m = await startMission(deps, USER, "home_affordability", { priceCents: eur(150_000) }, "chat");
      await runUntilSettled(deps, USER, m.id);
      return store.chat.at(-1)!.body;
    };
    expect(await can(20_000, "madrid")).toMatch(/^Todavía no\..*tipo general \(Comunidad de Madrid\): 9\.?000\s€.*tipo reducido/);
    expect(await can(90_000, "madrid")).toMatch(/^Sí.*tipo general \(Comunidad de Madrid\)/);
    expect(await can(90_000, null)).toMatch(/^Sí.*añade la tuya en el Pasaporte/);
    const unknown = await ask(null);
    expect(unknown.result).toMatchObject({ taxCents: null, costsCents: eur(22_000), cashNeededCents: eur(66_000) });
    expect(unknown.said).toMatch(/cuento un 10\s?% del precio.*añade la tuya en el Pasaporte/);
  });

  it("stops after the Passport read when essentials are missing, and says so", async () => {
    const { store, deps } = setup({ passport: {} });
    const m = await startMission(deps, USER, "home_affordability", { priceCents: eur(220_000) }, "chat");
    const r = await runUntilSettled(deps, USER, m.id);
    expect(r.status).toBe("completed");
    const steps = await store.listSteps(USER, m.id);
    expect(steps.map((s) => s.status)).toEqual(["done", "done", "skipped", "skipped", "skipped"]);
    expect((await store.getMission(USER, m.id))!.result).toMatchObject({ status: "needs_data" });
  });
});

describe("mortgage_ready_90: the flagship mission", () => {
  it("waits for approval, then activates the plan and hands out tasks", async () => {
    const { store, deps } = setup();
    const m = await startMission(deps, USER, "mortgage_ready_90", {}, "mission_control");
    const r = await runUntilSettled(deps, USER, m.id);
    expect(r.status).toBe("waiting");
    expect((await store.getMission(USER, m.id))!.status).toBe("waiting_approval");

    // Waiting means waiting: more ticks do nothing.
    expect((await tick(deps, USER, m.id)).status).toBe("waiting");

    const [approval] = [...store.approvals.values()];
    expect(approval).toMatchObject({ action: "activate_plan", status: "pending" });
    expect(approval.payload.monthlySavingNeededCents).toBe(eur(500));
    expect(store.chat.at(-1)!.card).toMatchObject({ type: "approval", approvalId: approval.id });

    const plan = (await store.listSteps(USER, m.id)).find((s) => s.key === "plan")!.output!;
    expect(plan.depositClosable).toBe(false);

    const decided = await decide(deps, USER, approval.id, "approved", "mission_control");
    expect(decided.ok).toBe(true);
    expect((await runUntilSettled(deps, USER, m.id)).status).toBe("completed");

    const result = (await store.getMission(USER, m.id))!.result!;
    expect(result.activated).toBe(true);
    expect(result.potentialCutsMonthlyCents).toBeGreaterThanOrEqual(eur(140));
    // Everyone's tasks are there, with their owner, week and order, and the day the plan started.
    const tasks = store.tasks.filter((t) => t.stepId === null);
    expect(tasks.map((t) => t.params.order)).toEqual(tasks.map((_, i) => i));
    expect(tasks.every((t) => ["you", "agent"].includes(String(t.params.owner)) && Number(t.params.week) >= 1 && Number(t.params.week) <= 13)).toBe(true);
    expect(tasks.find((t) => t.titleKey === "plan.requestCirbe")!.params).toMatchObject({ owner: "you", week: 2 });
    expect(tasks.find((t) => t.titleKey === "plan.automateSaving")!.params).toMatchObject({ amount: eur(360) });
    expect(tasks.find((t) => t.titleKey === "plan.finalCheck")!.params).toMatchObject({ owner: "agent", week: 13 });
    expect(result.startedOn).toBe(todayMadrid(deps.now()));
    expect(result.startingSavingsCents).toBe(eur(60_900));
    const decision = store.auditLog.find((a) => a.event === "approval.approved")!;
    expect(decision).toMatchObject({ actor: "user", entityId: approval.id });
  });

  it("works a plan out again if it was prepared when plans could ask for more than people earn", async () => {
    const { store, deps } = setup();
    const m = await startMission(deps, USER, "mortgage_ready_90", {}, "chat");
    await runUntilSettled(deps, USER, m.id);
    const step = (await store.listSteps(USER, m.id)).find((s) => s.key === "plan")!;
    const { monthlyTransferCents: _new, ...old } = step.output!;
    const weeks = JSON.parse(JSON.stringify(old.weeks).replace(/"amount":36000/, '"amount":1534000'));
    await store.updateStep(USER, step.id, { output: { ...old, weeks } });
    await decide(deps, USER, [...store.approvals.keys()][0], "approved", "chat");
    await runUntilSettled(deps, USER, m.id);
    expect(store.tasks.find((t) => t.titleKey === "plan.automateSaving")!.params.amount).toBe(eur(360));
    expect(JSON.stringify((await store.getMission(USER, m.id))!.result!.plan)).not.toContain("1534000");
  });

  it("does nothing on rejection, and a decision can't be made twice", async () => {
    const { store, deps } = setup();
    const m = await startMission(deps, USER, "mortgage_ready_90", {}, "chat");
    await runUntilSettled(deps, USER, m.id);
    const [approval] = [...store.approvals.values()];
    expect((await decide(deps, USER, approval.id, "rejected", "chat")).ok).toBe(true);
    expect(await decide(deps, USER, approval.id, "approved", "chat")).toEqual({ ok: false, reason: "already_decided" });
    await runUntilSettled(deps, USER, m.id);
    expect((await store.getMission(USER, m.id))!.result!.activated).toBe(false);
    expect(store.tasks.filter((t) => t.stepId === null)).toHaveLength(0);
    expect(events(store)).toContain("approval.rejected");
  });

  it("knows the deposit gap closes once cuts are approved", async () => {
    const { store, deps } = setup({ approvedCutsMonthlyCents: eur(200) });
    const m = await startMission(deps, USER, "mortgage_ready_90", {}, "chat");
    await runUntilSettled(deps, USER, m.id);
    const plan = (await store.listSteps(USER, m.id)).find((s) => s.key === "plan")!.output!;
    expect(plan.depositClosable).toBe(true);
  });
});

describe("trust controls", () => {
  it("pause-all stops execution mid-mission and resuming continues it", async () => {
    const { store, deps } = setup();
    const m = await startMission(deps, USER, "home_affordability", { priceCents: eur(220_000) }, "chat");
    await tick(deps, USER, m.id);
    store.data.paused = true;
    for (let i = 0; i < 5; i++) expect((await tick(deps, USER, m.id)).status).toBe("paused");
    expect((await store.listSteps(USER, m.id)).filter((s) => s.status === "done")).toHaveLength(1);
    expect((await tickAll(deps, USER)).paused).toBe(true);

    store.data.paused = false;
    expect((await runUntilSettled(deps, USER, m.id)).status).toBe("completed");
  });

  it("doesn't propose an emergency-fund plan when nothing is left at the end of the month", async () => {
    const { store, deps } = setup({ recurringCosts: [] });
    store.data.passport["expenses.essential_monthly"] = { ...store.data.passport["expenses.essential_monthly"]!, value: eur(2_600) };
    const m = await startMission(deps, USER, "emergency_fund", { targetCents: eur(10_000) }, "chat");
    expect((await runUntilSettled(deps, USER, m.id)).status).toBe("completed");
    expect(store.approvals.size).toBe(0);
    const text = store.chat.at(-1)!.body;
    expect(text).toMatch(/no te queda dinero para ahorrar/);
    expect(text).not.toMatch(/en 0 meses/);
  });

  it("tells an open screen when a mission stops on a permission, once", async () => {
    const { store, deps } = setup({ permissions: { mortgage: { read_passport: false } } });
    await startMission(deps, USER, "home_affordability", { priceCents: eur(220_000) }, "chat");
    const moved: number[] = [];
    for (let i = 0; i < 6; i++) moved.push((await tickAll(deps, USER)).advanced);
    expect([...store.missions.values()][0].status).toBe("blocked");
    const stoppedAt = moved.lastIndexOf(1);
    expect(stoppedAt).toBeGreaterThan(0);
    // The stop itself counted as a change; staying stopped doesn't.
    expect(moved.slice(0, stoppedAt + 1).every((n) => n === 1)).toBe(true);
    expect(moved.slice(stoppedAt + 1).every((n) => n === 0)).toBe(true);
    expect(moved.length - 1 - stoppedAt).toBeGreaterThan(0);
  });

  it("an agent without permission blocks its step until the user allows it", async () => {
    const { store, deps } = setup({ permissions: { mortgage: { read_passport: false } } });
    const m = await startMission(deps, USER, "home_affordability", { priceCents: eur(220_000) }, "chat");
    expect((await runUntilSettled(deps, USER, m.id)).status).toBe("blocked");
    expect((await store.getMission(USER, m.id))!.status).toBe("blocked");
    expect((await store.listSteps(USER, m.id)).find((s) => s.key === "cash")!.status).toBe("blocked");
    expect(store.auditLog.filter((a) => a.event === "step.blocked")).toHaveLength(1);
    // Ticking again doesn't spam the audit log.
    await tick(deps, USER, m.id);
    expect(store.auditLog.filter((a) => a.event === "step.blocked")).toHaveLength(1);

    store.data.permissions = {};
    expect((await runUntilSettled(deps, USER, m.id)).status).toBe("completed");
    expect(events(store)).toContain("step.unblocked");
  });

  it("two concurrent ticks never run the same step twice", async () => {
    const { store, deps } = setup();
    const m = await startMission(deps, USER, "home_affordability", { priceCents: eur(220_000) }, "chat");
    const results = await Promise.all([tick(deps, USER, m.id), tick(deps, USER, m.id)]);
    expect(results.map((r) => r.status).sort()).toEqual(["advanced", "noop"]);
    expect(store.auditLog.filter((a) => a.event === "step.completed")).toHaveLength(1);
  });

  it("rejects cross-user access at the store", async () => {
    const { store } = setup();
    await expect(store.getMission("someone-else", "x")).rejects.toThrow();
  });
});

describe("savings missions", () => {
  it("cut €200/month: approval turns cuts into to-dos and marks the bills, never cancels", async () => {
    const { store, deps } = setup();
    const m = await startMission(deps, USER, "cut_spending", { targetMonthlyCents: eur(200) }, "chat");
    expect((await runUntilSettled(deps, USER, m.id)).status).toBe("waiting");
    const [approval] = [...store.approvals.values()];
    expect(approval.action).toBe("apply_spending_cuts");
    expect(approval.payload.totalMonthlyCents).toBe(eur(202.88));

    await decide(deps, USER, approval.id, "approved", "chat");
    await runUntilSettled(deps, USER, m.id);
    const marked = store.data.recurringCosts.filter((c) => c.status === "to_cancel").map((c) => c.name).sort();
    expect(marked).toEqual(["Disney+", "Fibra + móvil", "Gimnasio", "HBO Max"]);
    expect(store.data.recurringCosts.some((c) => c.status === "cancelled")).toBe(false);
    expect(store.tasks.filter((t) => t.titleKey.startsWith("cuts."))).toHaveLength(5);
    expect(events(store)).toContain("effect.costs_marked");
    // Each to-do knows which spending figure its bill is in, even if the bill is deleted later.
    const essential = Object.fromEntries(store.tasks.filter((t) => t.titleKey.startsWith("cuts.")).map((t) => [t.params.name || "limit", t.params.essential]));
    expect(essential).toEqual({ "Fibra + móvil": true, Gimnasio: false, "HBO Max": false, "Disney+": false, limit: false });
  });

  it("doesn't propose a second limit on variable spending, in the mission or in the 90-day plan", async () => {
    const { store, deps } = setup({ spendingCapped: true });
    const cuts = await startMission(deps, USER, "cut_spending", { targetMonthlyCents: eur(200) }, "chat");
    await runUntilSettled(deps, USER, cuts.id);
    const step = (await store.listSteps(USER, cuts.id)).find((s) => s.key === "cuts")!.output as { actions: { kind: string }[]; totalMonthlyCents: number };
    expect(step.actions.map((x) => x.kind)).not.toContain("cap_discretionary");
    // 32 + 24,90 + 10,99 + 9,99 + 5,99 + 5,99 + 4,16
    expect(step.totalMonthlyCents).toBe(eur(94.02));

    const plan = await startMission(deps, USER, "mortgage_ready_90", { priceCents: eur(230_000) }, "chat");
    await runUntilSettled(deps, USER, plan.id);
    const capacity = (await store.listSteps(USER, plan.id)).find((s) => s.key === "capacity")!.output!;
    expect(capacity.potentialCutsMonthlyCents).toBe(eur(94.02));
  });

  it("an old proposal only creates to-dos for what can still be cut, for what it saves today", async () => {
    const { store, deps } = setup();
    const [first, second] = [
      await startMission(deps, USER, "cut_spending", { targetMonthlyCents: eur(200) }, "chat"),
      await startMission(deps, USER, "cut_spending", { targetMonthlyCents: eur(200) }, "chat"),
    ];
    for (const m of [first, second]) await runUntilSettled(deps, USER, m.id);
    const approve = async (missionId: string) => {
      const approval = [...store.approvals.values()].find((a) => a.missionId === missionId)!;
      await decide(deps, USER, approval.id, "approved", "chat");
      await runUntilSettled(deps, USER, missionId);
      return (await store.getMission(USER, missionId))!.result as JsonObject;
    };
    expect(await approve(first.id)).toMatchObject({ applied: true });
    store.data.spendingCapped = true;
    // The user did it all, except that the phone only went down to 60 €.
    for (const c of store.data.recurringCosts) {
      if (c.name === "Fibra + móvil") Object.assign(c, { amountCents: eur(60), status: "active" });
      else if (c.status === "to_cancel") c.status = "cancelled";
    }
    const todos = () => store.tasks.filter((t) => t.titleKey.startsWith("cuts."));
    const before = todos().length;
    expect(await approve(second.id)).toMatchObject({ applied: true });
    expect(todos().slice(before).map((t) => [t.params.name, t.params.amount])).toEqual([["Fibra + móvil", eur(20)]]);
    // The result and the chat speak of what became a to-do, not of the old proposal.
    expect((await store.getMission(USER, second.id))!.result).toMatchObject({ totalMonthlyCents: eur(20), reachedTarget: false, actions: [{ costName: "Fibra + móvil" }] });
    expect(store.chat.at(-1)!.body).toMatch(/20\s€ al mes de los 200\s€/);
    expect(store.chat.at(-1)!.body).not.toMatch(/202,88/);
  });

  it("never turns a cut into a to-do for more than was approved", async () => {
    const { store, deps } = setup();
    const m = await startMission(deps, USER, "cut_spending", { targetMonthlyCents: eur(200) }, "chat");
    await runUntilSettled(deps, USER, m.id);
    store.data.passport["expenses.discretionary_monthly"]!.value = eur(1_000);
    await decide(deps, USER, [...store.approvals.keys()][0], "approved", "chat");
    await runUntilSettled(deps, USER, m.id);
    expect(store.tasks.find((t) => t.titleKey === "cuts.cap_discretionary")!.params.amount).toBe(eur(125));
    expect((await store.getMission(USER, m.id))!.result).toMatchObject({ totalMonthlyCents: eur(202.88), reachedTarget: true });
  });

  it.each(["insertTasks", "setRecurringCostStatus"] as const)("loses no approved cut, and repeats none, when %s fails once", async (method) => {
    let at = Date.parse("2026-12-19T12:00:00Z");
    const now = () => new Date(at);
    const store = new MemoryStore(USER, luciaData(), now);
    const deps = { store, now };
    const m = await startMission(deps, USER, "cut_spending", { targetMonthlyCents: eur(200) }, "chat");
    await runUntilSettled(deps, USER, m.id);
    const real = store[method].bind(store) as (...args: unknown[]) => Promise<void>;
    let failed = false;
    (store as unknown as Record<string, unknown>)[method] = async (...args: unknown[]) => {
      if (!failed && (failed = true)) throw new Error("connection lost");
      return real(...args);
    };
    await decide(deps, USER, [...store.approvals.keys()][0], "approved", "chat").catch(() => {});
    await runUntilSettled(deps, USER, m.id).catch(() => {});
    at += 60 * 60_000; // The daily run finds it half-way.
    await runUntilSettled(deps, USER, m.id);
    expect(failed).toBe(true);
    expect((await store.getMission(USER, m.id))!.status).toBe("completed");
    const cuts = store.tasks.filter((t) => t.titleKey.startsWith("cuts."));
    expect(cuts).toHaveLength(5);
    expect(cuts.reduce((sum, t) => sum + Number(t.params.amount), 0)).toBe(eur(202.88));
    expect(store.data.recurringCosts.filter((c) => c.status === "to_cancel")).toHaveLength(4);
  });

  it("approving a proposal with nothing left to cut says so, and creates nothing", async () => {
    const { store, deps } = setup();
    const m = await startMission(deps, USER, "cut_spending", { targetMonthlyCents: eur(200) }, "chat");
    await runUntilSettled(deps, USER, m.id);
    store.data.recurringCosts = [];
    store.data.spendingCapped = true;
    await decide(deps, USER, [...store.approvals.keys()][0], "approved", "chat");
    await runUntilSettled(deps, USER, m.id);
    expect((await store.getMission(USER, m.id))!.result).toMatchObject({ applied: false, outdated: true, declined: false });
    expect(store.tasks.filter((t) => t.titleKey.startsWith("cuts."))).toEqual([]);
    expect(store.chat.at(-1)!.body).toContain("no creo tareas nuevas");
  });

  it("€10,000 emergency fund: deposit first, then the fund, saved as a goal on approval", async () => {
    const { store, deps } = setup();
    const m = await startMission(deps, USER, "emergency_fund", { targetCents: eur(10_000) }, "chat");
    await runUntilSettled(deps, USER, m.id);
    const plan = (await store.listSteps(USER, m.id)).find((s) => s.key === "plan")!.output!;
    expect(plan).toMatchObject({ remainingCents: eur(7_000), monthlyCents: eur(360), startsAfterMonths: 5, monthsToGoal: 20 });
    const [approval] = [...store.approvals.values()];
    await decide(deps, USER, approval.id, "approved", "chat");
    await runUntilSettled(deps, USER, m.id);
    const goal = store.data.goals.find((g) => g.kind === "emergency_fund")!;
    expect(goal).toMatchObject({ targetCents: eur(10_000), monthlyContributionCents: eur(360), savedCents: eur(3_000) });
  });

  it("sharing the Passport records consent and sends nothing", async () => {
    const { store, deps } = setup();
    const m = await startMission(deps, USER, "share_passport", {}, "mission_control");
    await runUntilSettled(deps, USER, m.id);
    const [approval] = [...store.approvals.values()];
    expect(approval.action).toBe("share_passport_with_broker");
    await decide(deps, USER, approval.id, "approved", "mission_control");
    await runUntilSettled(deps, USER, m.id);
    expect(events(store)).toContain("passport.share_simulated");
    expect((await store.getMission(USER, m.id))!.result).toMatchObject({ approved: true, shared: false, simulated: true });
  });
});
