/**
 * Gentle questions about answers that don't seem to fit together, for the
 * review at the end of onboarding (DECISIONS.md D38). They never block: the
 * person may well be right. Amounts are shown as typed, never corrected.
 */
import { numberField, type PassportFieldKey, type PassportFields } from "./fields";

export type Doubt = {
  kind: "overspending" | "yearly_income" | "tiny_amount" | "tenure_longer_than_career" | "low_home_price";
  /** The answer to look at again. */
  field: PassportFieldKey;
  /** Amounts in cents, or a plain number for `months` and `age`. */
  params: Record<string, number>;
};

const EUR = 100;
/** Above this a month, people have usually typed their yearly pay. */
const LIKELY_YEARLY_INCOME = 15_000 * EUR;
/** "25" for twenty-five thousand: nobody lives on, or counts as savings, less than this. */
const TINY = 100 * EUR;
const LOW_HOME_PRICE = 20_000 * EUR;
const YOUNGEST_WORKER = 16;

export function doubts(f: PassportFields): Doubt[] {
  const out: Doubt[] = [];
  const income = numberField(f, "employment.net_monthly_income");
  const essential = numberField(f, "expenses.essential_monthly");
  const discretionary = numberField(f, "expenses.discretionary_monthly") ?? 0;
  const debts = numberField(f, "debts.monthly_payments") ?? 0;
  const savings = numberField(f, "accounts.liquid_savings");
  const price = numberField(f, "goals.target_home_price");
  const age = numberField(f, "personal.age");
  const tenure = numberField(f, "employment.tenure_months");

  for (const [field, amount] of [
    ["employment.net_monthly_income", income],
    ["expenses.essential_monthly", essential],
    ["accounts.liquid_savings", savings],
  ] as const) {
    if (amount !== undefined && amount > 0 && amount < TINY) out.push({ kind: "tiny_amount", field, params: { amount } });
  }

  if (income !== undefined && income > LIKELY_YEARLY_INCOME) {
    out.push({ kind: "yearly_income", field: "employment.net_monthly_income", params: { amount: income } });
  }

  const spending = (essential ?? 0) + discretionary + debts;
  if (income !== undefined && income >= TINY && spending > income) {
    out.push({ kind: "overspending", field: "expenses.essential_monthly", params: { spending, income } });
  }

  if (age !== undefined && tenure !== undefined && tenure > Math.max(0, age - YOUNGEST_WORKER) * 12) {
    out.push({ kind: "tenure_longer_than_career", field: "employment.tenure_months", params: { months: tenure, age } });
  }

  if (price !== undefined && price < LOW_HOME_PRICE) {
    out.push({ kind: "low_home_price", field: "goals.target_home_price", params: { price } });
  }
  return out;
}
