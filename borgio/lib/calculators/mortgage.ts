/**
 * Mortgage maths. Pure functions, integer cents in and out, rates as decimals
 * (0.029 = 2.9% TIN). French amortisation (cuota constante), the standard in
 * Spain. Nothing here is ever produced by a model.
 */
import { clamp, type MortgageAssumptions } from "./assumptions";
import { otherCosts, transferTax } from "./purchase-costs";

/** Constant monthly payment for a loan. Returns cents, rounded to the cent. */
export function monthlyPayment(principalCents: number, annualRate: number, termYears: number): number {
  if (principalCents <= 0 || termYears <= 0) return 0;
  const n = Math.round(termYears * 12);
  const r = annualRate / 12;
  if (r === 0) return Math.round(principalCents / n);
  return Math.round((principalCents * r) / (1 - Math.pow(1 + r, -n)));
}

/** The largest loan a monthly payment can service. Returns cents, rounded down. */
export function maxPrincipalForPayment(paymentCents: number, annualRate: number, termYears: number): number {
  if (paymentCents <= 0 || termYears <= 0) return 0;
  const n = Math.round(termYears * 12);
  const r = annualRate / 12;
  if (r === 0) return Math.floor(paymentCents * n);
  return Math.floor((paymentCents * (1 - Math.pow(1 + r, -n))) / r);
}

export type LoanSummary = {
  annualRate: number;
  monthlyPaymentCents: number;
  totalPaidCents: number;
  totalInterestCents: number;
};

export function loanSummary(principalCents: number, annualRate: number, termYears: number): LoanSummary {
  const pay = monthlyPayment(principalCents, annualRate, termYears);
  const total = pay * Math.round(termYears * 12);
  return {
    annualRate,
    monthlyPaymentCents: pay,
    totalPaidCents: total,
    totalInterestCents: Math.max(0, total - principalCents),
  };
}

/** Term capped so the loan ends by the lender's maximum age. */
export function effectiveTermYears(desiredYears: number, age: number | undefined, a: MortgageAssumptions): number {
  const desired = clamp(Math.round(desiredYears), 5, 40);
  if (age === undefined) return desired;
  return clamp(Math.min(desired, a.maxAgeAtEnd - age), 5, 40);
}

export type PurchaseCash = {
  priceCents: number;
  loanCents: number;
  depositCents: number;
  /** Taxes and fees: `taxCents` + `otherCostsCents`, or a flat share of the price when the region isn't known. */
  costsCents: number;
  taxCents: number | null;
  otherCostsCents: number | null;
  /** Deposit + purchase costs: the cash needed on the day. */
  cashNeededCents: number;
};

/** "How much deposit do I need?" for a given price. */
export function purchaseCash(priceCents: number, a: MortgageAssumptions): PurchaseCash {
  const loan = Math.round(priceCents * a.maxLtv);
  const deposit = priceCents - loan;
  const tax = a.region ? transferTax(priceCents, a.region) : null;
  const other = a.region ? otherCosts(priceCents) : null;
  const costs = tax === null || other === null ? Math.round(priceCents * a.purchaseCostsRate) : tax + other;
  return { priceCents, loanCents: loan, depositCents: deposit, costsCents: costs, taxCents: tax, otherCostsCents: other, cashNeededCents: deposit + costs };
}

/**
 * The dearest home (in whole euros) whose deposit and costs fit in some cash.
 * Regional taxes go in bands, so there's no formula to turn around; the cash
 * needed never falls as the price rises, so halving the range finds it.
 */
export function maxPriceForCash(cashCents: number, a: MortgageAssumptions): number {
  const fits = (euros: number) => purchaseCash(euros * 100, a).cashNeededCents <= cashCents;
  if (cashCents <= 0 || a.maxLtv >= 1) return 0;
  let low = 0;
  // The deposit alone already takes all the cash here.
  let high = Math.ceil(cashCents / 100 / (1 - a.maxLtv)) + 1;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (fits(mid)) low = mid;
    else high = mid;
  }
  return low * 100;
}

export type RateComparison = {
  fixed: LoanSummary;
  variable: LoanSummary;
  /** The variable loan if Euribor rose by the stress delta for the whole term. */
  variableStressed: LoanSummary;
  /** variable minus fixed, per month (negative = variable is cheaper today). */
  monthlyDifferenceCents: number;
};

/** Fixed vs variable, using the editable Euribor assumption. */
export function compareFixedVariable(loanCents: number, termYears: number, a: MortgageAssumptions): RateComparison {
  const fixed = loanSummary(loanCents, a.fixedRate, termYears);
  const variableRate = Math.max(0, a.euribor12m + a.variableSpread);
  const variable = loanSummary(loanCents, variableRate, termYears);
  const variableStressed = loanSummary(loanCents, variableRate + a.stressRateDelta, termYears);
  return {
    fixed,
    variable,
    variableStressed,
    monthlyDifferenceCents: variable.monthlyPaymentCents - fixed.monthlyPaymentCents,
  };
}
