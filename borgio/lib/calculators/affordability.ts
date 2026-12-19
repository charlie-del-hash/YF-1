/**
 * Affordability: "Can I buy a €X home?" and "How much can I afford?".
 * Debt-to-income here is (mortgage payment + other debt payments) / net
 * monthly income — the "ratio de endeudamiento" Spanish lenders look at.
 */
import type { MortgageAssumptions } from "./assumptions";
import { loanSummary, maxPrincipalForPayment, monthlyPayment, purchaseCash, type PurchaseCash } from "./mortgage";

export type AffordabilityInput = {
  netMonthlyIncomeCents: number;
  monthlyDebtCents: number;
  /** Savings available for the purchase (emergency fund already set aside). */
  availableSavingsCents: number;
  annualRate: number;
  termYears: number;
  assumptions: MortgageAssumptions;
};

export type Affordability = {
  maxMonthlyPaymentCents: number;
  maxLoanCents: number;
  maxPriceByIncomeCents: number;
  maxPriceBySavingsCents: number;
  maxPriceCents: number;
  limitedBy: "income" | "savings";
};

export function affordability(i: AffordabilityInput): Affordability {
  const a = i.assumptions;
  const maxPayment = Math.max(0, Math.floor(i.netMonthlyIncomeCents * a.maxPaymentToIncome) - i.monthlyDebtCents);
  const maxLoan = maxPrincipalForPayment(maxPayment, i.annualRate, i.termYears);
  const byIncome = Math.floor(maxLoan / a.maxLtv);
  const cashShare = 1 - a.maxLtv + a.purchaseCostsRate;
  const bySavings = cashShare > 0 ? Math.floor(Math.max(0, i.availableSavingsCents) / cashShare) : 0;
  return {
    maxMonthlyPaymentCents: maxPayment,
    maxLoanCents: maxLoan,
    maxPriceByIncomeCents: byIncome,
    maxPriceBySavingsCents: bySavings,
    maxPriceCents: Math.min(byIncome, bySavings),
    limitedBy: byIncome <= bySavings ? "income" : "savings",
  };
}

export type Verdict = "ready" | "stretch" | "not_yet";
export type VerdictReason = "no_income" | "cash_gap" | "dti_over_stretch" | "dti_over_cap" | "stress_over_stretch";

export type PurchaseAssessment = PurchaseCash & {
  availableSavingsCents: number;
  cashGapCents: number;
  monthlyPaymentCents: number;
  debtToIncome: number;
  stress: { annualRate: number; monthlyPaymentCents: number; debtToIncome: number };
  annualRate: number;
  termYears: number;
  totalInterestCents: number;
  /** Everything paid over the life of the loan plus deposit and costs. */
  totalCostCents: number;
  verdict: Verdict;
  reasons: VerdictReason[];
};

export function assessPurchase(i: AffordabilityInput & { priceCents: number }): PurchaseAssessment {
  const a = i.assumptions;
  const cash = purchaseCash(i.priceCents, a);
  const loan = loanSummary(cash.loanCents, i.annualRate, i.termYears);
  const stressRate = i.annualRate + a.stressRateDelta;
  const stressPayment = monthlyPayment(cash.loanCents, stressRate, i.termYears);
  const income = i.netMonthlyIncomeCents;
  const dti = income > 0 ? (loan.monthlyPaymentCents + i.monthlyDebtCents) / income : Infinity;
  const stressDti = income > 0 ? (stressPayment + i.monthlyDebtCents) / income : Infinity;
  const cashGap = Math.max(0, cash.cashNeededCents - Math.max(0, i.availableSavingsCents));

  const reasons: VerdictReason[] = [];
  if (income <= 0) reasons.push("no_income");
  if (cashGap > 0) reasons.push("cash_gap");
  if (dti > a.stretchPaymentToIncome) reasons.push("dti_over_stretch");
  else if (dti > a.maxPaymentToIncome) reasons.push("dti_over_cap");
  if (stressDti > a.stretchPaymentToIncome && dti <= a.stretchPaymentToIncome) reasons.push("stress_over_stretch");

  let verdict: Verdict = "ready";
  if (reasons.some((r) => r === "no_income" || r === "cash_gap" || r === "dti_over_stretch")) verdict = "not_yet";
  else if (reasons.length > 0) verdict = "stretch";

  return {
    ...cash,
    availableSavingsCents: Math.max(0, i.availableSavingsCents),
    cashGapCents: cashGap,
    monthlyPaymentCents: loan.monthlyPaymentCents,
    debtToIncome: dti,
    stress: { annualRate: stressRate, monthlyPaymentCents: stressPayment, debtToIncome: stressDti },
    annualRate: i.annualRate,
    termYears: i.termYears,
    totalInterestCents: loan.totalInterestCents,
    totalCostCents: loan.totalPaidCents + cash.depositCents + cash.costsCents,
    verdict,
    reasons,
  };
}

/** Savings available for a purchase once the emergency fund is kept aside. */
export function availableForPurchase(liquidSavingsCents: number, emergencyReserveCents: number): number {
  return Math.max(0, liquidSavingsCents - Math.max(0, emergencyReserveCents));
}
