/**
 * What the spending cuts someone approved add to a monthly surplus worked out
 * from the Passport (DECISIONS.md D43). Pure: the store passes the to-dos each
 * approval left, and this says how much of them isn't in the spending yet.
 */
import type { JsonObject } from "../agents/types";
import type { RecurringCostInput } from "../calculators/savings";
import { numberField, type PassportFieldKey, type PassportFields } from "../passport/fields";

export const SPENDING_CAP = "cuts.cap_discretionary";

export type CutTodo = {
  titleKey: string;
  /** name, amount, costId, essential; then saved, dropped and spendingWas (null if there was no figure), once it's closed. */
  params: JsonObject;
  createdAt: string;
  /** When it was closed, and that day in Madrid. Null while it's still to do. */
  done: { at: string; day: string } | null;
};

/** The spending figure in the Passport that a cut lowers. */
export const spendingField = (essential: boolean): PassportFieldKey => (essential ? "expenses.essential_monthly" : "expenses.discretionary_monthly");

type Bill = Pick<RecurringCostInput, "id" | "name" | "essential">;
type Counted = { amountCents: number; savedCents: number | null; doneAt: string | null };

export function approvedCuts({ todos, bills, passport }: { todos: CutTodo[]; bills: Bill[]; passport: PassportFields }): { monthlyCents: number; spendingCapped: boolean } {
  const byBill = new Map<string, Counted[]>();

  for (const { titleKey, params: p, createdAt, done } of [...todos].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    if (p.dropped === true) continue;
    // To-dos from before `costId` only have the bill's name.
    const bill = bills.find((b) => (typeof p.costId === "string" ? b.id === p.costId : b.name === p.name));
    const field = spendingField(typeof p.essential === "boolean" ? p.essential : (bill?.essential ?? false));
    const spending = numberField(passport, field);
    // With no figure, the surplus takes that spending as 0 €: there's nothing to lower.
    if (spending === undefined) continue;
    // Once the figure has changed after the cut, the cut is already in it.
    const day = passport[field]!.as_of.slice(0, 10);
    if (done && (day > done.day || (p.spendingWas !== undefined && p.spendingWas !== spending))) continue;

    const cut: Counted = { amountCents: num(p.amount) ?? 0, savedCents: num(p.saved), doneAt: done?.at ?? null };
    const isCap = titleKey === SPENDING_CAP;
    const key = isCap ? SPENDING_CAP : String(p.costId ?? bill?.id ?? p.name);
    const list = byBill.get(key) ?? [];
    const last = list.at(-1);
    // Approved twice while the first was still to do, it's the same saving. After the first was done, it's a further one.
    if (last && (isCap || last.doneAt === null || last.doneAt > createdAt)) {
      list[list.length - 1] = { amountCents: cut.amountCents, savedCents: cut.savedCents ?? last.savedCents, doneAt: cut.doneAt && last.doneAt ? (cut.doneAt > last.doneAt ? cut.doneAt : last.doneAt) : null };
    } else list.push(cut);
    byBill.set(key, list);
  }

  const monthlyCents = [...byBill.values()].flat().reduce((sum, c) => sum + (c.savedCents ?? c.amountCents), 0);
  return { monthlyCents, spendingCapped: byBill.has(SPENDING_CAP) };
}

const num = (v: unknown) => (typeof v === "number" ? v : null);
