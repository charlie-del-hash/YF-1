import { beforeEach, describe, expect, it, vi } from "vitest";
import { closeBillTodos, isAboutBill } from "./todos";

/** Just enough of the client for closeBillTodos: one open to-do, one Passport read, and what gets written. */
const db = vi.hoisted(() => ({ passport: { data: null as unknown, error: null as unknown }, written: [] as Record<string, unknown>[] }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "like", "neq"]) q[m] = () => q;
      q.order = async () => ({ data: [{ id: "t1", params: { costId: "b1", name: "Móvil", amount: 3_200 } }], error: null });
      q.maybeSingle = async () => db.passport;
      q.update = (row: Record<string, unknown>) => {
        db.written.push({ table, ...row });
        return { eq: () => ({ eq: async () => ({ error: null }) }) };
      };
      return q;
    },
  }),
}));

describe("closing a cut's to-do keeps the spending figure of that moment (D43)", () => {
  const bill = { id: "b1", name: "Móvil", essential: true };
  const figure = (value: number) => ({ data: { fields: { "expenses.essential_monthly": { value, source: "manual", as_of: "2026-12-01", confidence: "self_reported" } } }, error: null });
  const params = () => db.written.at(-1)!.params as Record<string, unknown>;
  beforeEach(() => void (db.written.length = 0));

  it("the figure, or null if they never gave one", async () => {
    db.passport = figure(149_000);
    expect(await closeBillTodos("u1", bill, { savedMonthlyCents: 1_200 })).toEqual({ ok: true });
    expect(params()).toMatchObject({ saved: 1_200, spendingWas: 149_000 });
    db.passport = { data: { fields: {} }, error: null };
    await closeBillTodos("u1", bill);
    expect(params()).toHaveProperty("spendingWas", null);
  });

  it("nothing if it can't be read, or if the cut is dropped", async () => {
    db.passport = { data: null, error: { message: "connection lost" } };
    expect(await closeBillTodos("u1", bill)).toEqual({ ok: true });
    expect(params()).not.toHaveProperty("spendingWas");
    db.passport = figure(149_000);
    await closeBillTodos("u1", bill, { dropped: true });
    expect(params()).toMatchObject({ dropped: true });
    expect(params()).not.toHaveProperty("spendingWas");
  });
});

describe("isAboutBill", () => {
  const bill = { id: "b1", name: "Móvil" };
  it("matches by bill, so two bills with the same name aren't confused", () => {
    expect(isAboutBill({ costId: "b1", name: "Móvil" }, bill)).toBe(true);
    expect(isAboutBill({ costId: "b2", name: "Móvil" }, bill)).toBe(false);
  });
  it("falls back to the name for older to-dos", () => {
    expect(isAboutBill({ name: "Móvil" }, bill)).toBe(true);
    expect(isAboutBill({ name: "Gimnasio" }, bill)).toBe(false);
  });
});
