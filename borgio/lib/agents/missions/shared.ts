import { availableForPurchase } from "../../calculators/affordability";
import { effectiveTermYears } from "../../calculators/mortgage";
import { monthlySurplus } from "../../calculators/savings";
import { numberField, type PassportFieldKey } from "../../passport/fields";
import type { EngineData, Evidence, Json, JsonObject, StepContext, StepOutcome } from "../types";

/** Converts calculator output to JSON-safe data: non-finite numbers become null. */
export function asJson(value: unknown): JsonObject {
  return JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === "number" && !Number.isFinite(v) ? null : v))) as JsonObject;
}

export function fieldEvidence(data: EngineData, field: PassportFieldKey): Evidence {
  const rec = data.passport[field];
  return rec
    ? { kind: "passport_field", field, confidence: rec.confidence, source: rec.source, as_of: rec.as_of }
    : { kind: "missing_field", field };
}

export function num(o: JsonObject | undefined, key: string): number {
  const v = o?.[key];
  return typeof v === "number" ? v : 0;
}

export function optNum(o: JsonObject | undefined, key: string): number | null {
  const v = o?.[key];
  return typeof v === "number" ? v : null;
}

export function str(o: JsonObject | undefined, key: string): string | null {
  const v = o?.[key];
  return typeof v === "string" ? v : null;
}

export function arr(o: JsonObject | undefined, key: string): Json[] {
  const v = o?.[key];
  return Array.isArray(v) ? v : [];
}

export function emergencyReserve(data: EngineData): number {
  return data.goals.find((g) => g.kind === "emergency_fund")?.savedCents ?? 0;
}

const CORE_FIELDS: PassportFieldKey[] = [
  "employment.net_monthly_income",
  "accounts.liquid_savings",
  "debts.monthly_payments",
];

/**
 * The Passport agent's standard read: income, debts, savings and spending,
 * each with its provenance as evidence. Stops the mission when the essentials
 * are missing, rather than guessing.
 */
export function gatherFinancials(ctx: StepContext, required: PassportFieldKey[] = CORE_FIELDS, also: PassportFieldKey[] = []): StepOutcome {
  const d = ctx.data;
  const fields: PassportFieldKey[] = [
    ...new Set<PassportFieldKey>([
      ...required,
      "employment.net_monthly_income",
      "accounts.liquid_savings",
      "debts.monthly_payments",
      "expenses.essential_monthly",
      "expenses.discretionary_monthly",
      "personal.age",
      ...also,
    ]),
  ];
  const evidence = fields.map((f) => fieldEvidence(d, f));
  const missing = required.filter((f) => d.passport[f] === undefined);

  const income = numberField(d.passport, "employment.net_monthly_income") ?? 0;
  const debts = numberField(d.passport, "debts.monthly_payments") ?? 0;
  const liquid = numberField(d.passport, "accounts.liquid_savings") ?? 0;
  const essential = numberField(d.passport, "expenses.essential_monthly") ?? 0;
  const discretionary = numberField(d.passport, "expenses.discretionary_monthly") ?? 0;
  const reserve = emergencyReserve(d);
  const age = numberField(d.passport, "personal.age");

  return {
    output: asJson({
      incomeCents: income,
      debtsCents: debts,
      liquidCents: liquid,
      essentialCents: essential,
      discretionaryCents: discretionary,
      reserveCents: reserve,
      availableCents: availableForPurchase(liquid, reserve),
      surplusCents: monthlySurplus({
        netMonthlyIncomeCents: income,
        essentialMonthlyCents: essential,
        discretionaryMonthlyCents: discretionary,
        monthlyDebtCents: debts,
      }),
      age: age ?? null,
      termYears: effectiveTermYears(ctx.assumptions.defaultTermYears, age, ctx.assumptions),
      missing,
    }),
    evidence,
    stop: missing.length > 0,
  };
}

export const needsData = (ctx: StepContext): JsonObject | null => {
  const missing = arr(ctx.outputs.gather, "missing");
  return missing.length > 0 ? { status: "needs_data", missing } : null;
};
