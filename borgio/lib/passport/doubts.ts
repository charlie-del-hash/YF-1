/**
 * Gentle questions about answers that don't seem to fit together, for the
 * review at the end of onboarding (DECISIONS.md D38). They never block: the
 * person may well be right. Amounts are shown as typed, never corrected.
 */
import { numberField, stringField, type PassportFieldKey, type PassportFields } from "./fields";

export type Doubt = {
  kind: "overspending" | "yearly_income" | "small_monthly" | "small_savings" | "tenure_longer_than_career" | "low_home_price";
  /** The answer to look at again. */
  field: PassportFieldKey;
  /** Amounts in cents, or a plain number for `months` and `age`. */
  params: Record<string, number>;
};

const EUR = 100;
/** Few people take home this much a month, and many earn it in a year. */
const LIKELY_YEARLY_INCOME = 10_000 * EUR;
/** Below this, a monthly income or essential spending is probably missing digits. */
const SMALL_MONTHLY = 50 * EUR;
/** Someone buying a home with less than this saved probably meant thousands. */
const SMALL_SAVINGS = 100 * EUR;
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
  const small = (n: number | undefined, limit: number): n is number => n !== undefined && n > 0 && n < limit;

  for (const [field, amount] of [["employment.net_monthly_income", income], ["expenses.essential_monthly", essential]] as const) {
    if (small(amount, SMALL_MONTHLY)) out.push({ kind: "small_monthly", field, params: { amount } });
  }
  const buying = stringField(f, "goals.home_intent");
  if (small(savings, SMALL_SAVINGS) && buying !== undefined && buying !== "none") {
    out.push({ kind: "small_savings", field: "accounts.liquid_savings", params: { amount: savings } });
  }

  if (income !== undefined && income > LIKELY_YEARLY_INCOME) {
    out.push({ kind: "yearly_income", field: "employment.net_monthly_income", params: { amount: income } });
  }

  const spending = (essential ?? 0) + discretionary + debts;
  // Without an income there's nothing to compare with; with a mistyped one, the question above is enough.
  if (income !== undefined && income >= SMALL_MONTHLY && spending > income) {
    out.push({ kind: "overspending", field: "expenses.essential_monthly", params: { spending, income } });
  }

  if (age !== undefined && tenure !== undefined && tenure > Math.max(0, age - YOUNGEST_WORKER) * 12) {
    out.push({ kind: "tenure_longer_than_career", field: "employment.tenure_months", params: { months: tenure, age } });
  }

  if (small(price, LOW_HOME_PRICE)) {
    out.push({ kind: "low_home_price", field: "goals.target_home_price", params: { price } });
  }
  return out;
}
