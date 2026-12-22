import { describe, expect, it } from "vitest";
import { findSpendingCuts } from "@/lib/calculators/savings";
import { LUCIA_RECURRING_COSTS, luciaPassportAsOf } from "@/lib/demo/lucia";
import type { PassportFields } from "@/lib/passport/fields";
import { approvedCuts, SPENDING_CAP, type CutTodo } from "./approved-cuts";

const passport = (over: { variable?: number | null; variableOn?: string; essentialOn?: string } = {}): PassportFields => {
  const p: PassportFields = {
    "expenses.essential_monthly": { value: 149_000, source: "manual", as_of: over.essentialOn ?? "2026-12-01", confidence: "self_reported" },
    "expenses.discretionary_monthly": { value: over.variable ?? 62_000, source: "manual", as_of: over.variableOn ?? "2026-12-01", confidence: "self_reported" },
  };
  if (over.variable === null) delete p["expenses.discretionary_monthly"];
  return p;
};
const bills = [
  { id: "hbo", name: "HBO Max", essential: false },
  { id: "phone", name: "Fibra + móvil", essential: true },
];
const todo = (params: CutTodo["params"], over: { on?: string; done?: string; titleKey?: string } = {}): CutTodo => ({
  titleKey: over.titleKey ?? "cuts.renegotiate_telecom",
  params,
  createdAt: `${over.on ?? "2026-12-10T10:00"}:00.000Z`,
  done: over.done ? { at: `${over.done}:00.000Z`, day: over.done.slice(0, 10) } : null,
});
const hbo = { name: "HBO Max", costId: "hbo", essential: false, amount: 1_099 };
const phone = { name: "Fibra + móvil", costId: "phone", essential: true, amount: 3_200 };
const total = (todos: CutTodo[], p = passport(), b = bills) => approvedCuts({ todos, bills: b, passport: p }).monthlyCents;

describe("approved cuts that aren't in the Passport's spending yet", () => {
  it("counts a cut until the figure it lowers is newer than the day it was made", () => {
    expect(total([todo(hbo)])).toBe(1_099); // Still to do: no figure can include it.
    expect(total([todo(hbo)], passport({ variableOn: "2026-12-30" }))).toBe(1_099);
    const done = [todo(hbo, { done: "2026-12-12T09:00" })];
    expect(total(done)).toBe(1_099);
    expect(total(done, passport({ variableOn: "2026-12-13" }))).toBe(0);
    // The other figure says nothing about this bill.
    expect(total(done, passport({ essentialOn: "2026-12-30" }))).toBe(1_099);
    expect(total([todo(phone, { done: "2026-12-12T09:00" })], passport({ essentialOn: "2026-12-30" }))).toBe(0);
    expect(total([todo(phone, { done: "2026-12-12T09:00" })], passport({ variableOn: "2026-12-30" }))).toBe(3_200);
  });

  it("notices a figure changed later that same day", () => {
    const done = [todo({ ...hbo, spendingWas: 62_000 }, { done: "2026-12-12T09:00" })];
    expect(total(done, passport({ variableOn: "2026-12-12" }))).toBe(1_099);
    expect(total(done, passport({ variableOn: "2026-12-12", variable: 60_901 }))).toBe(0);
  });

  it("notices a figure given for the first time after the cut was made", () => {
    const done = [todo({ ...hbo, spendingWas: null }, { done: "2026-12-12T09:00" })];
    expect(total(done, passport({ variableOn: "2026-12-12", variable: 60_901 }))).toBe(0);
  });

  it("counts nothing on a spending figure they never gave: the surplus already takes it as 0 €", () => {
    expect(total([todo(hbo)], passport({ variable: null }))).toBe(0);
    expect(total([todo(phone)], passport({ variable: null }))).toBe(3_200);
  });

  it("counts what was really saved, and nothing for a cut that was dropped", () => {
    expect(total([todo({ ...phone, saved: 1_200 }, { done: "2026-12-12T09:00" })])).toBe(1_200);
    expect(total([todo({ ...phone, saved: 4_000 }, { done: "2026-12-12T09:00" })])).toBe(4_000);
    expect(total([todo({ ...phone, dropped: true }, { done: "2026-12-12T09:00" }), todo(hbo)])).toBe(1_099);
    expect(total([])).toBe(0);
  });

  it("counts a bill once when two proposals were approved while it was still to do", () => {
    const twice = [todo(phone), todo(phone, { on: "2026-12-10T11:00" })];
    expect(total(twice)).toBe(3_200);
    // Both are closed together, and only one says what was saved.
    const closed = [todo({ ...phone, saved: 1_200 }, { done: "2026-12-12T09:00" }), todo(phone, { on: "2026-12-10T11:00", done: "2026-12-12T09:00" })];
    expect(total(closed)).toBe(1_200);
    expect(total([...closed].reverse())).toBe(1_200);
  });

  it("adds a further cut to a bill that had already gone down", () => {
    expect(total([todo({ ...phone, saved: 1_200 }, { done: "2026-12-12T09:00" }), todo({ ...phone, amount: 900 }, { on: "2026-12-20T10:00" })])).toBe(2_100);
  });

  it("has one limit on variable spending, however many times it was approved", () => {
    const cap = (amount: number, over = {}) => todo({ name: "", amount, essential: false }, { titleKey: SPENDING_CAP, ...over });
    expect(approvedCuts({ todos: [cap(12_500), cap(14_272, { on: "2026-12-11T10:00" })], bills, passport: passport() })).toEqual({ monthlyCents: 14_272, spendingCapped: true });
    expect(total([cap(12_500, { done: "2026-12-10T12:00" }), cap(12_500, { on: "2026-12-11T10:00" })])).toBe(12_500);
    // Once it's in the figure, a new limit can be proposed.
    const included = approvedCuts({ todos: [cap(12_500, { done: "2026-12-10T12:00" })], bills, passport: passport({ variableOn: "2026-12-30" }) });
    expect(included).toEqual({ monthlyCents: 0, spendingCapped: false });
  });

  it("knows which figure a deleted bill lowered, and finds the bill of an old to-do by its name", () => {
    const done = { done: "2026-12-12T09:00" };
    expect(total([todo(phone, done)], passport({ essentialOn: "2026-12-30" }), [])).toBe(0);
    const old = { name: "Fibra + móvil", amount: 3_200 };
    expect(total([todo(old, done)], passport({ essentialOn: "2026-12-30" }))).toBe(0);
    expect(total([todo(old), todo(phone, { on: "2026-12-10T11:00" })])).toBe(3_200);
  });

  it("two searches one after the other add up to what each bill can really give", () => {
    const costs = LUCIA_RECURRING_COSTS.map((c) => ({ id: c.name, name: c.name, category: c.category, amountCents: c.amount_cents, frequency: c.frequency, essential: c.essential, status: "active" as "active" | "to_cancel" }));
    const lucia = luciaPassportAsOf(new Date("2026-12-19T12:00:00Z"));
    const search = (alreadyCapped: boolean) => findSpendingCuts(costs, { targetMonthlyCents: 20_000, discretionaryMonthlyCents: 62_000, alreadyCapped });
    const approve = (r: ReturnType<typeof search>, on: string) =>
      r.actions.map((a) => {
        const bill = costs.find((c) => c.id === a.costId);
        if (bill) bill.status = "to_cancel";
        return todo({ name: a.costName ?? "", amount: a.monthlySavingCents, essential: bill?.essential ?? false, ...(a.costId && { costId: a.costId }) }, { titleKey: `cuts.${a.kind}`, on });
      });
    const first = approve(search(false), "2026-12-19T10:00");
    // 125 + 32 + 24,90 + 10,99 + 9,99
    expect(approvedCuts({ todos: first, bills: costs, passport: lucia })).toEqual({ monthlyCents: 20_288, spendingCapped: true });
    // If that limit is dropped, the next one is still 25% of what isn't a listed bill, cancelled or about to be.
    expect(search(false).allCandidates.find((c) => c.kind === "cap_discretionary")!.monthlySavingCents).toBe(12_500);
    const second = approve(search(true), "2026-12-19T11:00");
    // Glovo Prime and Uber One, 5,99 each, and Amazon Prime, 49,90 a year. No second limit.
    expect(second.map((t) => t.params.amount)).toEqual([599, 599, 416]);
    expect(approvedCuts({ todos: [...first, ...second], bills: costs, passport: lucia }).monthlyCents).toBe(21_902);
  });
});
