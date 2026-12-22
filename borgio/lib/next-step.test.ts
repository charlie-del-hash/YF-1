import { describe, expect, it } from "vitest";
import { luciaPassportAsOf } from "@/lib/demo/lucia";
import { nextStep, type NextStepInput } from "./next-step";

const passport = () => luciaPassportAsOf(new Date("2026-12-19T12:00:00Z"));
const base = (over: Partial<NextStepInput> = {}): NextStepInput => ({
  passport: passport(),
  documentTypes: [],
  canUpload: true,
  paused: false,
  pendingApprovals: 0,
  working: [],
  plan: "none",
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

  it("says agents are paused only when that is holding a mission up", () => {
    expect(nextStep(base({ paused: true, working: [running] }))).toEqual({ kind: "resume" });
    expect(nextStep(base({ paused: true })).kind).toBe("start_plan");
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
});
