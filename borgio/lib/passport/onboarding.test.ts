import { describe, expect, it } from "vitest";
import { ONBOARDING, applicableSteps, nextStep } from "./onboarding";
import type { PassportFields } from "./fields";

const rec = (value: string | number | boolean) => ({ value, source: "onboarding" as const, as_of: "2026-12-19", confidence: "self_reported" as const });

describe("onboarding flow", () => {
  it("skips tenure for people without a job", () => {
    const f: PassportFields = { "employment.status": rec("student") };
    const tenure = ONBOARDING.findIndex((q) => q.id === "employment.tenure_months");
    expect(nextStep(tenure, f)).toBe(tenure + 1);
    expect(applicableSteps(f)).not.toContain(tenure);
  });
  it("asks the target price only when buying", () => {
    const price = ONBOARDING.findIndex((q) => q.id === "goals.target_home_price");
    expect(nextStep(price, { "goals.home_intent": rec("none") })).toBe(ONBOARDING.length);
    expect(nextStep(price, { "goals.home_intent": rec("within_6_months") })).toBe(price);
  });
  it("requires the figures the mortgage agents can't work without", () => {
    const required = ONBOARDING.filter((q) => q.required).map((q) => q.id);
    expect(required).toEqual(
      expect.arrayContaining(["employment.net_monthly_income", "accounts.liquid_savings", "debts.monthly_payments"]),
    );
  });
});
