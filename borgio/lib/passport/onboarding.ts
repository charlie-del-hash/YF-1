/**
 * The conversational onboarding: one question per step, each mapped to a
 * Passport field (or the display name). Progress is the index of the next
 * question, stored on the profile, so people can leave and resume.
 */
import { EMPLOYMENT_STATUSES, HOME_INTENTS, REGIONS, stringField, type PassportFieldKey, type PassportFields } from "./fields";

export type OnboardingQuestion = {
  id: "name" | PassportFieldKey;
  input: "text" | "money" | "integer" | "choice" | "select" | "boolean";
  required: boolean;
  options?: readonly string[];
  when?: (f: PassportFields) => boolean;
};

const EMPLOYED = new Set(["permanent", "temporary", "civil_servant", "self_employed"]);
const BUYING = new Set(["exploring", "within_12_months", "within_6_months"]);

export const ONBOARDING: OnboardingQuestion[] = [
  { id: "name", input: "text", required: false },
  { id: "employment.status", input: "choice", options: EMPLOYMENT_STATUSES, required: true },
  { id: "employment.net_monthly_income", input: "money", required: true },
  { id: "employment.tenure_months", input: "integer", required: false, when: (f) => EMPLOYED.has(stringField(f, "employment.status") ?? "") },
  { id: "personal.age", input: "integer", required: false },
  { id: "personal.region", input: "select", options: REGIONS, required: false },
  { id: "expenses.essential_monthly", input: "money", required: true },
  { id: "expenses.discretionary_monthly", input: "money", required: false },
  { id: "accounts.liquid_savings", input: "money", required: true },
  { id: "debts.monthly_payments", input: "money", required: true },
  { id: "debts.missed_payments", input: "boolean", required: false },
  { id: "goals.home_intent", input: "choice", options: HOME_INTENTS, required: false },
  { id: "goals.target_home_price", input: "money", required: false, when: (f) => BUYING.has(stringField(f, "goals.home_intent") ?? "") },
];

/** The first step at or after `from` whose condition holds; ONBOARDING.length when finished. */
export function nextStep(from: number, fields: PassportFields): number {
  for (let i = Math.max(0, from); i < ONBOARDING.length; i++) {
    const q = ONBOARDING[i];
    if (!q.when || q.when(fields)) return i;
  }
  return ONBOARDING.length;
}

/** Steps that apply to this person, for "question n of total". */
export function applicableSteps(fields: PassportFields): number[] {
  return ONBOARDING.map((q, i) => (!q.when || q.when(fields) ? i : -1)).filter((i) => i >= 0);
}
