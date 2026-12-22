import { describe, expect, it } from "vitest";
import { luciaPassportAsOf } from "@/lib/demo/lucia";
import { nextStep, type NextStepInput } from "./next-step";
import type { PlanItem } from "./plan/state";

const passport = () => luciaPassportAsOf(new Date("2026-12-19T12:00:00Z"));
const base = (over: Partial<NextStepInput> = {}): NextStepInput => ({
  passport: passport(),
  documentTypes: [],
  canUpload: true,
  paused: false,
  pendingApprovals: 0,
  working: [],
  blocked: [],
  openTodos: 0,
  hasSpendingData: true,
  plan: "none",
  planTasks: [],
  waitingTasks: [],
  skippedDocs: [],
  cutsReviewed: false,
  ...over,
});
const running = { id: "m1", kind: "cut_spending" as const };
const without = (...keys: (keyof ReturnType<typeof passport>)[]) => {
  const p = passport();
  for (const k of keys) delete p[k];
  return p;
};

describe("nextStep", () => {
  it("puts an approval before everything else, even paused or with data missing", () => {
    const step = nextStep(base({ pendingApprovals: 2, paused: true, working: [running], passport: without("accounts.liquid_savings") }));
    expect(step).toEqual({ kind: "approve", count: 2 });
  });

  it("offers to resume whenever the next step needs agents, and only then", () => {
    expect(nextStep(base({ paused: true, working: [running] }))).toEqual({ kind: "resume" });
    expect(nextStep(base({ paused: true })).kind).toBe("resume"); // would have proposed the plan
    expect(nextStep(base({ paused: true, plan: "active" })).kind).toBe("upload_document"); // needs no agent
    expect(nextStep(base({ paused: true, passport: without("accounts.liquid_savings") })).kind).toBe("complete_data");
  });

  it("points to the permission when a mission is stuck on one, instead of proposing it again", () => {
    const stuck = { id: "m2", kind: "mortgage_ready_90" as const };
    expect(nextStep(base({ blocked: [stuck] }))).toEqual({ kind: "blocked", mission: "mortgage_ready_90", missionId: "m2" });
  });

  it("never says there's nothing pending while there are to-dos", () => {
    const settled = { plan: "declined" as const, canUpload: false, cutsReviewed: true };
    expect(nextStep(base({ ...settled, openTodos: 5 }))).toEqual({ kind: "todos", count: 5 });
    expect(nextStep(base(settled)).kind).toBe("all_set");
  });

  it("asks for spending data before looking for cuts in nothing", () => {
    const passport = without("expenses.discretionary_monthly");
    expect(nextStep(base({ plan: "active", canUpload: false, hasSpendingData: false, passport })).kind).toBe("add_costs");
    // Even after a review that found nothing, because there was nothing to look at.
    expect(nextStep(base({ plan: "active", canUpload: false, hasSpendingData: false, cutsReviewed: true, passport })).kind).toBe("add_costs");
  });

  it("takes \"nothing\" for an answer: no bills and 0 € on leisure isn't asked about again", () => {
    const nothing = passport();
    nothing["expenses.discretionary_monthly"]!.value = 0;
    expect(nextStep(base({ plan: "active", canUpload: false, hasSpendingData: false, passport: nothing })).kind).toBe("all_set");
    expect(nextStep(base({ plan: "active", canUpload: false, hasSpendingData: false, passport: without("expenses.discretionary_monthly") })).kind).toBe("add_costs");
  });

  it("asks for data only when a calculation can't run without it", () => {
    expect(nextStep(base({ passport: without("employment.net_monthly_income", "debts.monthly_payments") }))).toEqual({
      kind: "complete_data",
      fields: ["employment.net_monthly_income", "debts.monthly_payments"],
    });
    // Age, region and tenure can be skipped in onboarding: not asked again here.
    expect(nextStep(base({ passport: without("personal.age", "personal.region", "employment.tenure_months") })).kind).toBe("start_plan");
  });

  it("shows what the agents are doing while they work", () => {
    expect(nextStep(base({ working: [running] }))).toEqual({ kind: "wait", mission: "cut_spending", missionId: "m1" });
  });

  it("proposes the 90-day plan to someone who wants a home, once", () => {
    expect(nextStep(base()).kind).toBe("start_plan");
    expect(nextStep(base({ plan: "active" })).kind).toBe("upload_document");
    expect(nextStep(base({ plan: "declined" })).kind).toBe("upload_document");
  });

  it("puts this week's plan task before documents and cuts, and says how many follow", () => {
    const task = (key: string): PlanItem => ({ id: key, key, titleKey: `plan.${key}`, agent: "passport", owner: "you", week: 1, params: {}, state: "now", byData: false, tickable: true, result: null, waiting: false });
    const step = nextStep(base({ plan: "active", planTasks: [task("confirmPassport"), task("requestCirbe")] }));
    expect(step).toMatchObject({ kind: "plan_task", task: { key: "confirmPassport" }, more: 1 });
    // Agents don't do these, so a pause doesn't hide them.
    expect(nextStep(base({ plan: "active", paused: true, planTasks: [task("requestCirbe")] })).kind).toBe("plan_task");
  });

  it("asks for the first missing document, and never asks demo visitors", () => {
    expect(nextStep(base({ plan: "active", documentTypes: ["id_document"] }))).toEqual({ kind: "upload_document", doc: "payslip", missing: 4 });
    expect(nextStep(base({ plan: "active", canUpload: false })).kind).toBe("cut_spending");
  });

  it("skips the home-buying steps for someone who isn't buying", () => {
    const p = passport();
    p["goals.home_intent"] = { ...p["goals.home_intent"]!, value: "none" };
    expect(nextStep(base({ passport: p })).kind).toBe("cut_spending");
    expect(nextStep(base({ passport: p, cutsReviewed: true })).kind).toBe("all_set");
  });

  it("doesn't chase plan tasks once someone no longer wants to buy", () => {
    const p = passport();
    p["goals.home_intent"] = { ...p["goals.home_intent"]!, value: "none" };
    const task = { id: "t", key: "requestCirbe", state: "late" } as PlanItem;
    expect(nextStep(base({ plan: "active", planTasks: [task] })).kind).toBe("plan_task");
    expect(nextStep(base({ plan: "active", planTasks: [task], passport: p })).kind).toBe("cut_spending");
  });

  it("closes a finished plan and offers a new one, until the user turns it down", () => {
    expect(nextStep(base({ plan: "finished" }))).toEqual({ kind: "plan_finished" });
    expect(nextStep(base({ plan: "finished", paused: true }))).toEqual({ kind: "resume" });
    expect(nextStep(base({ plan: "declined", canUpload: false })).kind).toBe("cut_spending");
  });

  it("doesn't bring back on home an upload the user skipped in the plan", () => {
    const all = { plan: "active" as const, documentTypes: ["payslip" as const, "tax_return" as const, "work_history" as const] };
    expect(nextStep(base(all))).toEqual({ kind: "upload_document", doc: "id_document", missing: 2 });
    expect(nextStep(base({ ...all, skippedDocs: ["id_document"] }))).toEqual({ kind: "upload_document", doc: "bank_statement", missing: 1 });
    expect(nextStep(base({ ...all, skippedDocs: ["id_document", "bank_statement"] })).kind).toBe("cut_spending");
  });

  it("asks for what an agent needs once the user's own tasks are done", () => {
    const waiting = { id: "w", key: "checkSavings", state: "now", waiting: true, result: { outcome: "need_savings", need: "savings" } } as unknown as PlanItem;
    const mine = { id: "t", key: "requestCirbe", state: "now" } as PlanItem;
    expect(nextStep(base({ plan: "active", planTasks: [mine], waitingTasks: [waiting] })).kind).toBe("plan_task");
    expect(nextStep(base({ plan: "active", waitingTasks: [waiting] }))).toEqual({ kind: "agent_waiting", task: waiting, need: "savings" });
  });
});
