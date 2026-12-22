/**
 * Mortgage readiness and the 90-day plan. Pure functions over the passport:
 * every gap names the number or document behind it, and every plan task is a
 * message key plus parameters the calculators produced.
 */
import type { DocType, PassportFieldKey, PassportFields } from "../passport/fields";
import { PASSPORT_FIELDS, appliesTo, boolField, numberField, stringField } from "../passport/fields";
import { affordability, assessPurchase, availableForPurchase, type Affordability, type PurchaseAssessment, type Verdict } from "./affordability";
import { assumptionsFor, type MortgageAssumptions } from "./assumptions";
import { effectiveTermYears } from "./mortgage";
import { monthlySurplus } from "./savings";

export type GapKind = "data" | "deposit" | "dti" | "stress" | "documents" | "employment" | "tenure" | "credit";

export type Gap = {
  kind: GapKind;
  severity: "blocker" | "warning";
  amountCents?: number;
  ratio?: number;
  months?: number;
  docTypes?: DocType[];
  fields?: PassportFieldKey[];
};

export type Readiness = {
  assessable: boolean;
  missingData: PassportFieldKey[];
  score: number;
  verdict: Verdict | "unknown";
  targetPriceCents: number | null;
  availableSavingsCents: number;
  monthlySurplusCents: number;
  /** Without both kinds of spending, the surplus is only an upper limit. */
  spendingKnown: boolean;
  termYears: number;
  affordability: Affordability | null;
  assessment: PurchaseAssessment | null;
  gaps: Gap[];
  requiredDocs: DocType[];
  missingDocs: DocType[];
};

export function requiredDocuments(employmentStatus: string | undefined): DocType[] {
  switch (employmentStatus) {
    case "permanent":
    case "temporary":
    case "civil_servant":
      return ["id_document", "payslip", "tax_return", "work_history", "bank_statement"];
    case "self_employed":
      return ["id_document", "tax_return", "work_history", "bank_statement"];
    default:
      return ["id_document", "tax_return", "bank_statement"];
  }
}

/** Without these there is no verdict at all. */
export const ASSESSMENT_FIELDS: PassportFieldKey[] = [
  "employment.net_monthly_income",
  "accounts.liquid_savings",
  "debts.monthly_payments",
];

export function mortgageReadiness(i: {
  fields: PassportFields;
  documentTypes: DocType[];
  emergencyReserveCents: number;
  targetPriceCents?: number | null;
  assumptions: MortgageAssumptions;
  annualRate?: number;
}): Readiness {
  const f = i.fields;
  const a = assumptionsFor(f, i.assumptions);
  const missingData = (Object.keys(PASSPORT_FIELDS) as PassportFieldKey[]).filter((k) => {
    const def = PASSPORT_FIELDS[k];
    return "mortgageCritical" in def && def.mortgageCritical && f[k] === undefined && appliesTo(k, f);
  });
  const assessable = ASSESSMENT_FIELDS.every((k) => f[k] !== undefined);

  const income = numberField(f, "employment.net_monthly_income") ?? 0;
  const debts = numberField(f, "debts.monthly_payments") ?? 0;
  const liquid = numberField(f, "accounts.liquid_savings") ?? 0;
  const age = numberField(f, "personal.age");
  const termYears = effectiveTermYears(a.defaultTermYears, age, a);
  const available = availableForPurchase(liquid, i.emergencyReserveCents);
  const surplus = monthlySurplus({
    netMonthlyIncomeCents: income,
    essentialMonthlyCents: numberField(f, "expenses.essential_monthly") ?? 0,
    discretionaryMonthlyCents: numberField(f, "expenses.discretionary_monthly") ?? 0,
    monthlyDebtCents: debts,
  });
  const rate = i.annualRate ?? a.fixedRate;

  const employment = stringField(f, "employment.status");
  const requiredDocs = requiredDocuments(employment);
  const missingDocs = requiredDocs.filter((d) => !i.documentTypes.includes(d));

  const gaps: Gap[] = [];
  if (missingData.length > 0) gaps.push({ kind: "data", severity: assessable ? "warning" : "blocker", fields: missingData });

  let aff: Affordability | null = null;
  let assessment: PurchaseAssessment | null = null;
  let target: number | null = i.targetPriceCents ?? numberField(f, "goals.target_home_price") ?? null;

  if (assessable) {
    const base = { netMonthlyIncomeCents: income, monthlyDebtCents: debts, availableSavingsCents: available, annualRate: rate, termYears, assumptions: a };
    aff = affordability(base);
    if (target === null || target <= 0) target = aff.maxPriceCents > 0 ? aff.maxPriceCents : null;
    if (target !== null) {
      assessment = assessPurchase({ ...base, priceCents: target });
      if (assessment.cashGapCents > 0) gaps.push({ kind: "deposit", severity: "blocker", amountCents: assessment.cashGapCents });
      if (assessment.reasons.includes("dti_over_stretch")) gaps.push({ kind: "dti", severity: "blocker", ratio: assessment.debtToIncome });
      else if (assessment.reasons.includes("dti_over_cap")) gaps.push({ kind: "dti", severity: "warning", ratio: assessment.debtToIncome });
      if (assessment.reasons.includes("stress_over_stretch")) gaps.push({ kind: "stress", severity: "warning", ratio: assessment.stress.debtToIncome });
    }
  }

  if (employment === "unemployed" || employment === "student") gaps.push({ kind: "employment", severity: "blocker" });
  else if (employment === "temporary" || employment === "self_employed") gaps.push({ kind: "employment", severity: "warning" });

  const tenure = numberField(f, "employment.tenure_months");
  if (tenure !== undefined && tenure < 12 && employment !== "self_employed" && appliesTo("employment.tenure_months", f)) {
    gaps.push({ kind: "tenure", severity: "warning", months: 12 - tenure });
  }
  if (boolField(f, "debts.missed_payments") === true) gaps.push({ kind: "credit", severity: "blocker" });
  if (missingDocs.length > 0) gaps.push({ kind: "documents", severity: "warning", docTypes: missingDocs });

  const blockers = gaps.filter((g) => g.severity === "blocker").length;
  const warnings = gaps.length - blockers;
  const score = assessable ? Math.max(0, Math.min(100, 100 - blockers * 25 - warnings * 8)) : Math.min(30, 100 - missingData.length * 10);

  return {
    assessable,
    missingData,
    score,
    verdict: assessment ? assessment.verdict : "unknown",
    targetPriceCents: target,
    availableSavingsCents: available,
    monthlySurplusCents: surplus,
    spendingKnown: f["expenses.essential_monthly"] !== undefined && f["expenses.discretionary_monthly"] !== undefined,
    termYears,
    affordability: aff,
    assessment,
    gaps,
    requiredDocs,
    missingDocs,
  };
}

export type PlanTask = {
  key: string;
  params?: Record<string, number | string>;
  owner: "you" | "agent";
  agent?: "passport" | "mortgage" | "savings" | "documents" | "insurance";
};
export type PlanWeek = { week: number; tasks: PlanTask[] };

export type NinetyDayPlan = {
  weeks: PlanWeek[];
  /** What would close the deposit gap in three months, affordable or not. */
  monthlySavingNeededCents: number;
  /** What the plan asks them to save: never more than they have left. */
  monthlyTransferCents: number;
  /** Can the deposit gap close in three months with the surplus (+ any approved cuts)? */
  depositClosable: boolean;
  /** Cash gap left after 90 days at the current surplus plus cuts. */
  projectedGapAt90Cents: number;
  /** Can it close with the cuts the Savings agent has seen, too? True when their spending isn't known. */
  reachable: boolean;
  /** How long it takes at today's rate. Null when nothing is left to save, or spending isn't known. */
  monthsToClose: number | null;
};

const roundUpTo = (cents: number, step: number) => Math.ceil(cents / step) * step;
/** A price to aim for, down to the thousand euros: cents would claim a precision it doesn't have. */
const roundPrice = (cents: number) => Math.floor(cents / 100_000) * 100_000;
/** Below this it isn't a home's price, so it isn't advice. */
const LOWEST_PRICE = 2_000_000;

/** A week-by-week plan built from the actual gaps. Deterministic. */
export function ninetyDayPlan(r: Readiness, opts: { cutsMonthlyCents?: number; potentialCutsMonthlyCents?: number } = {}): NinetyDayPlan {
  const weeks = new Map<number, PlanTask[]>();
  const add = (week: number, task: PlanTask) => weeks.set(week, [...(weeks.get(week) ?? []), task]);

  const gap = (k: GapKind) => r.gaps.find((g) => g.kind === k);
  const cuts = Math.max(0, opts.cutsMonthlyCents ?? 0);
  const potential = Math.max(0, opts.potentialCutsMonthlyCents ?? 0);
  // Cuts fill the hole of someone who overspends before they count as saving.
  const left = r.monthlySurplusCents + cuts;
  const capacity = Math.max(0, left);
  const deposit = gap("deposit")?.amountCents ?? 0;
  const monthlyNeeded = roundUpTo(Math.ceil(deposit / 3), 1000);
  const closable = capacity * 3 >= deposit;
  const reachable = !r.spendingKnown || Math.max(0, left + potential) * 3 >= deposit;
  const transfer = r.spendingKnown ? Math.min(monthlyNeeded, Math.floor(capacity / 1000) * 1000) : 0;
  const lowerPrice = closable ? 0 : roundPrice(r.affordability?.maxPriceCents ?? 0);
  const considerLowerPrice: PlanTask = { key: "considerLowerPrice", params: { price: lowerPrice }, owner: "you", agent: "mortgage" };

  add(1, { key: "confirmPassport", owner: "you", agent: "passport" });
  // Out of reach in 90 days even with cuts: that comes before anything else.
  if (!reachable && lowerPrice >= LOWEST_PRICE) add(1, considerLowerPrice);
  if (deposit > 0 && !r.spendingKnown) add(1, { key: "addSpending", owner: "you", agent: "savings" });
  const data = gap("data");
  if (data?.fields?.length) add(1, { key: "completeData", params: { count: data.fields.length }, owner: "you", agent: "passport" });
  for (const d of r.missingDocs) add(1, { key: "uploadDoc", params: { doc: d }, owner: "you", agent: "documents" });
  if (r.missingDocs.length > 0) add(1, { key: "trackDocs", owner: "agent", agent: "documents" });

  add(2, { key: "requestCirbe", owner: "you", agent: "mortgage" });
  if (gap("credit")) add(2, { key: "fixCredit", owner: "you", agent: "mortgage" });

  if (deposit > 0) {
    if (!r.spendingKnown) add(2, { key: "automateWhatsLeft", owner: "you", agent: "savings" });
    if (transfer > 0) add(2, { key: "automateSaving", params: { amount: transfer }, owner: "you", agent: "savings" });
    if (capacity < monthlyNeeded && cuts === 0) {
      // No more than the agent has seen it could find, or 200 € to start looking.
      const amount = Math.min(roundUpTo(monthlyNeeded - capacity, 5000), Math.max(20_000, Math.floor(potential / 1000) * 1000));
      add(2, { key: "runCutSpending", params: { amount }, owner: "agent", agent: "savings" });
    }
    if (reachable && lowerPrice >= LOWEST_PRICE) add(3, considerLowerPrice);
    if (transfer > 0) for (const month of [1, 2, 3]) add(month * 4, { key: "checkSavings", params: { amount: transfer * month }, owner: "agent", agent: "savings" });
  }

  const incomePrice = roundPrice(r.affordability?.maxPriceByIncomeCents ?? 0);
  if (gap("dti") && incomePrice >= LOWEST_PRICE) add(3, { key: "reduceDti", params: { price: incomePrice }, owner: "you", agent: "mortgage" });
  if (gap("stress")) add(5, { key: "compareRates", owner: "agent", agent: "mortgage" });
  // Months still to go in a new job are shown as a gap: waiting isn't a task.
  if (gap("employment")) add(3, { key: "employmentEvidence", owner: "you", agent: "documents" });

  add(6, { key: "reviewInsurance", owner: "agent", agent: "insurance" });
  add(9, { key: "prepareSummary", owner: "agent", agent: "passport" });
  add(10, { key: "shareWithBroker", owner: "you", agent: "passport" });
  add(13, { key: "finalCheck", owner: "agent", agent: "mortgage" });

  return {
    weeks: [...weeks.entries()].sort(([x], [y]) => x - y).map(([week, tasks]) => ({ week, tasks })),
    monthlySavingNeededCents: monthlyNeeded,
    monthlyTransferCents: transfer,
    depositClosable: closable,
    projectedGapAt90Cents: Math.max(0, deposit - capacity * 3),
    reachable,
    monthsToClose: deposit > 0 && r.spendingKnown && capacity > 0 ? Math.ceil(deposit / capacity) : null,
  };
}

export type CoverageGap = { kind: "home_for_mortgage" | "life_for_mortgage" | "life_dependents" | "home_owned" | "health" | "income_protection"; severity: "high" | "medium" | "low" };

/** Insurance coverage gaps from the passport. Information, not a recommendation of any product. */
export function coverageGaps(f: PassportFields): CoverageGap[] {
  const gaps: CoverageGap[] = [];
  const intent = stringField(f, "goals.home_intent");
  const buying = intent === "within_6_months" || intent === "within_12_months";
  const ownsHome = boolField(f, "property.owns_home") === true;
  if (buying && boolField(f, "insurance.home") !== true) gaps.push({ kind: "home_for_mortgage", severity: "high" });
  if (ownsHome && boolField(f, "insurance.home") !== true) gaps.push({ kind: "home_owned", severity: "high" });
  if (buying && boolField(f, "insurance.life") !== true) gaps.push({ kind: "life_for_mortgage", severity: "medium" });
  if ((numberField(f, "personal.dependents") ?? 0) > 0 && boolField(f, "insurance.life") !== true) {
    gaps.push({ kind: "life_dependents", severity: "high" });
  }
  if (boolField(f, "insurance.health") === false) gaps.push({ kind: "health", severity: "low" });
  if (stringField(f, "employment.status") === "self_employed") gaps.push({ kind: "income_protection", severity: "medium" });
  return gaps;
}
