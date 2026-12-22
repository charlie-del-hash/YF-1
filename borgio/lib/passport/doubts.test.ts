import { describe, expect, it } from "vitest";
import { doubts } from "./doubts";
import type { PassportFieldKey, PassportFields } from "./fields";

const passport = (values: Partial<Record<PassportFieldKey, number>>): PassportFields =>
  Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { value, source: "onboarding", as_of: "2026-12-22", confidence: "self_reported" }]));

const ordinary = {
  "employment.net_monthly_income": 240_000,
  "expenses.essential_monthly": 130_000,
  "expenses.discretionary_monthly": 40_000,
  "debts.monthly_payments": 15_000,
  "accounts.liquid_savings": 2_500_000,
  "goals.target_home_price": 20_000_000,
  "personal.age": 34,
  "employment.tenure_months": 30,
} satisfies Partial<Record<PassportFieldKey, number>>;
const kinds = (over: Partial<Record<PassportFieldKey, number>>) => doubts(passport({ ...ordinary, ...over })).map((d) => d.kind);

describe("doubts", () => {
  it("has nothing to say about ordinary answers, or about none", () => {
    expect(doubts(passport(ordinary))).toEqual([]);
    expect(doubts({})).toEqual([]);
  });

  it("asks when spending and debts add up to more than the income", () => {
    expect(doubts(passport({ ...ordinary, "expenses.essential_monthly": 200_000 }))).toEqual([
      { kind: "overspending", field: "expenses.essential_monthly", params: { spending: 255_000, income: 240_000 } },
    ]);
    // Exactly the whole income is tight, not a contradiction.
    expect(kinds({ "expenses.essential_monthly": 185_000 })).toEqual([]);
  });

  it("asks whether a very high monthly income is really the yearly one", () => {
    expect(kinds({ "employment.net_monthly_income": 3_200_000 })).toEqual(["yearly_income"]);
    expect(kinds({ "employment.net_monthly_income": 1_500_000 })).toEqual([]);
  });

  it("asks about amounts typed without their thousands, but never about zero", () => {
    expect(kinds({ "accounts.liquid_savings": 2_500 })).toEqual(["tiny_amount"]);
    expect(kinds({ "accounts.liquid_savings": 0 })).toEqual([]);
    // One question, not two: with 24 € of income, everything is "more than you earn".
    expect(kinds({ "employment.net_monthly_income": 2_400 })).toEqual(["tiny_amount"]);
  });

  it("asks about more months in the job than a working life allows", () => {
    expect(kinds({ "personal.age": 20, "employment.tenure_months": 49 })).toEqual(["tenure_longer_than_career"]);
    expect(kinds({ "personal.age": 20, "employment.tenure_months": 48 })).toEqual([]);
  });

  it("asks about a home price that looks incomplete", () => {
    expect(kinds({ "goals.target_home_price": 200_000 })).toEqual(["low_home_price"]);
  });
});
