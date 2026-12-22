/**
 * Every assumption the calculators use, in one place, editable and labelled.
 * These are reasonable Spanish-market defaults for simulations, NOT facts about
 * any bank's lending criteria. Each must be checked before launch (see
 * DECISIONS.md D13), and the UI always shows them as assumptions.
 */
import { stringField, type PassportFields } from "../passport/fields";
import { TRANSFER_TAX, type Region } from "./purchase-costs";

export type MortgageAssumptions = {
  /** Max loan-to-value for a primary residence. Spanish banks usually lend up to 80%. */
  maxLtv: number;
  /** Payments (mortgage + other debts) as a share of net income considered comfortable. */
  maxPaymentToIncome: number;
  /** Beyond this share, most lenders would decline. Between the two is a "stretch". */
  stretchPaymentToIncome: number;
  /** Where the home is. Sets the taxes and fees of a resale purchase (purchase-costs.ts, D41). */
  region: Region | null;
  /** Taxes and fees as a flat share of the price, when `region` is null: it isn't known, or the user set their own figure. */
  purchaseCostsRate: number;
  /** Interest-rate rise used for the stress test, in absolute terms (0.02 = +2 points). */
  stressRateDelta: number;
  /** 12-month Euribor assumption for variable-rate simulations. */
  euribor12m: number;
  /** Spread over Euribor for a variable-rate mortgage. */
  variableSpread: number;
  /** Fixed-rate assumption (TIN). */
  fixedRate: number;
  /** Many lenders want the loan repaid by this age. */
  maxAgeAtEnd: number;
  defaultTermYears: number;
  /** Months of essential spending an emergency fund should cover. */
  emergencyFundMonths: number;
};

export const DEFAULT_ASSUMPTIONS: MortgageAssumptions = {
  maxLtv: 0.8,
  maxPaymentToIncome: 0.35,
  stretchPaymentToIncome: 0.4,
  region: null,
  purchaseCostsRate: 0.1,
  stressRateDelta: 0.02,
  euribor12m: 0.0225,
  variableSpread: 0.0075,
  fixedRate: 0.029,
  maxAgeAtEnd: 75,
  defaultTermYears: 30,
  emergencyFundMonths: 6,
};

/** Spending-cut benchmarks used by the Savings agent. Also assumptions. */
export const SPENDING_BENCHMARKS = {
  /** A low-cost gym in Spain, per month (cents). */
  lowCostGymCents: 2500,
  /** A competitive fibre + mobile bundle, per month (cents). */
  competitiveTelecomCents: 4000,
  /** Share of remaining discretionary spending a budget cap aims to save. */
  discretionaryCapShare: 0.25,
} as const;

/** Rough minutes of work each kind of agent step saves a person. Labelled as an estimate. */
export const MINUTES_SAVED_BY_STEP: Record<string, number> = {
  gather: 10,
  compute: 25,
  analyse: 30,
  plan: 45,
  request: 15,
  message: 2,
  approval: 0,
};

export function withAssumptions(overrides: Partial<MortgageAssumptions> = {}): MortgageAssumptions {
  const merged = { ...DEFAULT_ASSUMPTIONS, ...overrides };
  // Clamp to sane ranges so a bad override can't produce nonsense.
  return {
    ...merged,
    maxLtv: clamp(merged.maxLtv, 0.5, 0.95),
    maxPaymentToIncome: clamp(merged.maxPaymentToIncome, 0.2, 0.5),
    stretchPaymentToIncome: clamp(Math.max(merged.stretchPaymentToIncome, merged.maxPaymentToIncome), 0.2, 0.6),
    purchaseCostsRate: clamp(merged.purchaseCostsRate, 0, 0.2),
    stressRateDelta: clamp(merged.stressRateDelta, 0, 0.05),
    euribor12m: clamp(merged.euribor12m, -0.01, 0.1),
    variableSpread: clamp(merged.variableSpread, 0, 0.05),
    fixedRate: clamp(merged.fixedRate, 0, 0.12),
    maxAgeAtEnd: clamp(Math.round(merged.maxAgeAtEnd), 60, 85),
    defaultTermYears: clamp(Math.round(merged.defaultTermYears), 5, 40),
    emergencyFundMonths: clamp(Math.round(merged.emergencyFundMonths), 1, 12),
  };
}

/** The assumptions for someone's own purchase: their region's taxes. We take it that they buy where they live. */
export function assumptionsFor(passport: PassportFields, base: MortgageAssumptions = DEFAULT_ASSUMPTIONS): MortgageAssumptions {
  const region = stringField(passport, "personal.region");
  return region && Object.hasOwn(TRANSFER_TAX, region) ? { ...base, region: region as Region } : base;
}

export function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}
