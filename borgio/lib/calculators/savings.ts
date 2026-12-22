/**
 * Savings, spending and emergency-fund maths. Deterministic rules only: the
 * Savings agent finds candidates with these functions and asks for approval;
 * it never cancels anything itself.
 */
import { SPENDING_BENCHMARKS } from "./assumptions";

export function monthlySurplus(i: {
  netMonthlyIncomeCents: number;
  essentialMonthlyCents: number;
  discretionaryMonthlyCents: number;
  monthlyDebtCents: number;
}): number {
  return i.netMonthlyIncomeCents - i.essentialMonthlyCents - i.discretionaryMonthlyCents - i.monthlyDebtCents;
}

/** Whole months to save `remaining` at `monthly`. Infinity if it never gets there. */
export function monthsToGoal(remainingCents: number, monthlyCents: number): number {
  if (remainingCents <= 0) return 0;
  if (monthlyCents <= 0) return Infinity;
  return Math.ceil(remainingCents / monthlyCents);
}

export type EmergencyFundPlan = {
  targetCents: number;
  savedCents: number;
  remainingCents: number;
  /** How many months of essential spending the saved amount already covers. */
  coverageMonths: number;
  /** Months of essentials the target covers. */
  targetCoverageMonths: number;
  monthlyCents: number;
  monthsToGoal: number;
};

export function emergencyFundPlan(i: {
  targetCents: number;
  savedCents: number;
  monthlyCents: number;
  essentialMonthlyCents: number;
}): EmergencyFundPlan {
  const remaining = Math.max(0, i.targetCents - i.savedCents);
  const ess = Math.max(1, i.essentialMonthlyCents);
  return {
    targetCents: i.targetCents,
    savedCents: i.savedCents,
    remainingCents: remaining,
    coverageMonths: Math.floor((i.savedCents / ess) * 10) / 10,
    targetCoverageMonths: Math.floor((i.targetCents / ess) * 10) / 10,
    monthlyCents: Math.max(0, i.monthlyCents),
    monthsToGoal: monthsToGoal(remaining, i.monthlyCents),
  };
}

export type RecurringCostInput = {
  id: string;
  name: string;
  category: string;
  amountCents: number;
  frequency: "monthly" | "yearly";
  essential: boolean;
  status: "active" | "to_cancel" | "cancelled";
};

export const monthlyAmount = (c: Pick<RecurringCostInput, "amountCents" | "frequency">) =>
  c.frequency === "yearly" ? Math.round(c.amountCents / 12) : c.amountCents;

export type SpendingActionKind =
  | "cancel_duplicate_streaming"
  | "switch_gym"
  | "renegotiate_telecom"
  | "cancel_membership"
  | "review_yearly"
  | "cap_discretionary";

export type SpendingAction = {
  kind: SpendingActionKind;
  /** The recurring cost it applies to, if any (the budget cap applies to none). */
  costId?: string;
  costName?: string;
  monthlySavingCents: number;
};

const MEMBERSHIP_CATEGORIES = new Set(["delivery", "transport"]);

/**
 * Candidate cuts, biggest first, until the target is reached. The rules are
 * deliberately simple and explainable; every action names the bill it is about
 * and the saving is computed from that bill, not guessed.
 */
export function findSpendingCuts(
  costs: RecurringCostInput[],
  opts: { targetMonthlyCents: number; discretionaryMonthlyCents: number },
): { actions: SpendingAction[]; allCandidates: SpendingAction[]; totalMonthlyCents: number; reachedTarget: boolean } {
  const active = costs.filter((c) => c.status === "active" && c.category !== "loan");
  const candidates: SpendingAction[] = [];

  // 1. Several streaming services: keep the most expensive, cancel the rest.
  const streaming = active.filter((c) => c.category === "streaming").sort((x, y) => monthlyAmount(y) - monthlyAmount(x));
  for (const c of streaming.slice(1)) {
    candidates.push({ kind: "cancel_duplicate_streaming", costId: c.id, costName: c.name, monthlySavingCents: monthlyAmount(c) });
  }

  for (const c of active) {
    const m = monthlyAmount(c);
    if (c.category === "gym" && m > SPENDING_BENCHMARKS.lowCostGymCents) {
      candidates.push({ kind: "switch_gym", costId: c.id, costName: c.name, monthlySavingCents: m - SPENDING_BENCHMARKS.lowCostGymCents });
    } else if (c.category === "telecom" && m > SPENDING_BENCHMARKS.competitiveTelecomCents) {
      candidates.push({
        kind: "renegotiate_telecom",
        costId: c.id,
        costName: c.name,
        monthlySavingCents: m - SPENDING_BENCHMARKS.competitiveTelecomCents,
      });
    } else if (!c.essential && MEMBERSHIP_CATEGORIES.has(c.category)) {
      candidates.push({ kind: "cancel_membership", costId: c.id, costName: c.name, monthlySavingCents: m });
    } else if (!c.essential && c.frequency === "yearly" && c.category !== "streaming" && c.category !== "insurance") {
      // Not insurance: it may be compulsory, or something the mortgage needs.
      candidates.push({ kind: "review_yearly", costId: c.id, costName: c.name, monthlySavingCents: m });
    }
  }

  // 2. A cap on the discretionary spending that isn't already a listed subscription.
  const listedNonEssential = active.filter((c) => !c.essential).reduce((s, c) => s + monthlyAmount(c), 0);
  const looseDiscretionary = Math.max(0, opts.discretionaryMonthlyCents - listedNonEssential);
  const cap = Math.round(looseDiscretionary * SPENDING_BENCHMARKS.discretionaryCapShare);
  if (cap > 0) candidates.push({ kind: "cap_discretionary", monthlySavingCents: cap });

  const sorted = candidates.filter((c) => c.monthlySavingCents > 0).sort((x, y) => y.monthlySavingCents - x.monthlySavingCents);
  const actions: SpendingAction[] = [];
  let total = 0;
  for (const c of sorted) {
    if (total >= opts.targetMonthlyCents) break;
    actions.push(c);
    total += c.monthlySavingCents;
  }
  return { actions, allCandidates: sorted, totalMonthlyCents: total, reachedTarget: total >= opts.targetMonthlyCents };
}

/** A cut the user said yes to. Dates are days (YYYY-MM-DD). */
export type ApprovedCut = {
  amountCents: number;
  /** What they said they really save, once they changed the bill. */
  savedCents: number | null;
  /** They decided not to make it after all. */
  dropped: boolean;
  /** The day they said it was done, or null while it's still to do. */
  doneOn: string | null;
  /** The day of the spending figure in the Passport that this cut lowers. */
  spendingOn: string | null;
};

/**
 * What approved cuts add to a surplus worked out from the Passport's spending.
 * Once that figure is newer than the cut, the cut is already in it.
 */
export function cutsToCount(cuts: ApprovedCut[]): number {
  return cuts.reduce((sum, c) => {
    const included = c.doneOn !== null && c.spendingOn !== null && c.spendingOn > c.doneOn;
    return c.dropped || included ? sum : sum + (c.savedCents ?? c.amountCents);
  }, 0);
}

export type ProjectionPoint = { year: number; contributedCents: number; valueCents: number; realValueCents: number };

/**
 * Investment scenario: monthly contributions compounding at an assumed annual
 * return, with an inflation-adjusted line. Education and simulation only.
 */
export function investmentProjection(i: {
  initialCents: number;
  monthlyCents: number;
  annualReturn: number;
  years: number;
  inflation: number;
}): ProjectionPoint[] {
  const points: ProjectionPoint[] = [];
  const r = Math.pow(1 + i.annualReturn, 1 / 12) - 1;
  let value = Math.max(0, i.initialCents);
  let contributed = Math.max(0, i.initialCents);
  points.push({ year: 0, contributedCents: contributed, valueCents: value, realValueCents: value });
  for (let year = 1; year <= Math.max(0, Math.round(i.years)); year++) {
    for (let mth = 0; mth < 12; mth++) {
      value = value * (1 + r) + Math.max(0, i.monthlyCents);
      contributed += Math.max(0, i.monthlyCents);
    }
    const real = value / Math.pow(1 + i.inflation, year);
    points.push({ year, contributedCents: Math.round(contributed), valueCents: Math.round(value), realValueCents: Math.round(real) });
  }
  return points;
}
