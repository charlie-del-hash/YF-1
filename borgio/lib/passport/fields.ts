/**
 * The Financial Passport field registry. One definition per field: its section,
 * type, validation bounds, how much it counts towards completeness, whether the
 * mortgage agents need it, and which document can verify it.
 *
 * Field keys are stable identifiers stored in `financial_passports.fields`.
 * Money is always integer cents.
 */

export const PASSPORT_SECTIONS = [
  "personal",
  "employment",
  "expenses",
  "accounts",
  "debts",
  "investments",
  "property",
  "insurance",
  "goals",
  "risk",
] as const;
export type PassportSection = (typeof PASSPORT_SECTIONS)[number];

export const DOC_TYPES = [
  "payslip",
  "tax_return",
  "work_history",
  "bank_statement",
  "id_document",
  "employment_contract",
  "other",
] as const;
export type DocType = (typeof DOC_TYPES)[number];

export const CONFIDENCE_LEVELS = ["self_reported", "document_verified", "bank_verified"] as const;
export type Confidence = (typeof CONFIDENCE_LEVELS)[number];

export const FIELD_SOURCES = ["onboarding", "manual", "document", "bank", "demo", "agent"] as const;
export type FieldSource = (typeof FIELD_SOURCES)[number];

export const REGIONS = [
  "andalucia",
  "aragon",
  "asturias",
  "baleares",
  "canarias",
  "cantabria",
  "castilla_la_mancha",
  "castilla_y_leon",
  "cataluna",
  "ceuta",
  "comunidad_valenciana",
  "extremadura",
  "galicia",
  "la_rioja",
  "madrid",
  "melilla",
  "murcia",
  "navarra",
  "pais_vasco",
] as const;

export const EMPLOYMENT_STATUSES = [
  "permanent",
  "temporary",
  "self_employed",
  "civil_servant",
  "unemployed",
  "retired",
  "student",
] as const;

export const HOME_INTENTS = ["none", "exploring", "within_12_months", "within_6_months"] as const;
export const RISK_TOLERANCES = ["low", "medium", "high"] as const;

type BaseDef = {
  section: PassportSection;
  /** Relative weight in the completeness score. */
  weight: number;
  /** Needed by the mortgage agents to give a verdict. */
  mortgageCritical?: boolean;
  /** A document of this type can back the field. */
  verifiedBy?: DocType;
};

export type FieldDef =
  | (BaseDef & { type: "money"; min: number; max: number })
  | (BaseDef & { type: "integer"; min: number; max: number })
  | (BaseDef & { type: "enum"; options: readonly string[] })
  | (BaseDef & { type: "boolean" });

const EUR = 100; // cents per euro
const money = (section: PassportSection, weight: number, extra: Partial<BaseDef> = {}, max = 100_000_000 * EUR): FieldDef => ({
  section,
  weight,
  type: "money",
  min: 0,
  max,
  ...extra,
});

export const PASSPORT_FIELDS = {
  "personal.age": { section: "personal", type: "integer", min: 18, max: 100, weight: 1, mortgageCritical: true },
  "personal.region": { section: "personal", type: "enum", options: REGIONS, weight: 1 },
  "personal.household_size": { section: "personal", type: "integer", min: 1, max: 12, weight: 0.5 },
  "personal.dependents": { section: "personal", type: "integer", min: 0, max: 12, weight: 0.5 },

  "employment.status": {
    section: "employment",
    type: "enum",
    options: EMPLOYMENT_STATUSES,
    weight: 2,
    mortgageCritical: true,
    verifiedBy: "employment_contract",
  },
  "employment.tenure_months": {
    section: "employment",
    type: "integer",
    min: 0,
    max: 720,
    weight: 1,
    mortgageCritical: true,
    verifiedBy: "work_history",
  },
  "employment.net_monthly_income": money("employment", 3, { mortgageCritical: true, verifiedBy: "payslip" }, 1_000_000 * EUR),
  "employment.partner_net_monthly_income": money("employment", 0.5, {}, 1_000_000 * EUR),

  "expenses.essential_monthly": money("expenses", 2, { mortgageCritical: true }, 1_000_000 * EUR),
  "expenses.discretionary_monthly": money("expenses", 1, {}, 1_000_000 * EUR),
  "expenses.current_rent": money("expenses", 1, {}, 1_000_000 * EUR),

  "accounts.liquid_savings": money("accounts", 3, { mortgageCritical: true, verifiedBy: "bank_statement" }),
  "accounts.bank_count": { section: "accounts", type: "integer", min: 0, max: 30, weight: 0.5 },

  "debts.monthly_payments": money("debts", 2, { mortgageCritical: true }, 1_000_000 * EUR),
  "debts.outstanding_total": money("debts", 1),
  "debts.missed_payments": { section: "debts", type: "boolean", weight: 1, mortgageCritical: true },

  "investments.portfolio_value": money("investments", 1),
  "investments.pension_value": money("investments", 0.5),

  "property.owns_home": { section: "property", type: "boolean", weight: 1 },
  "property.home_value": money("property", 0.5),

  "insurance.life": { section: "insurance", type: "boolean", weight: 0.5 },
  "insurance.home": { section: "insurance", type: "boolean", weight: 0.5 },
  "insurance.health": { section: "insurance", type: "boolean", weight: 0.5 },

  "goals.home_intent": { section: "goals", type: "enum", options: HOME_INTENTS, weight: 1 },
  "goals.target_home_price": money("goals", 1, {}, 50_000_000 * EUR),
  "goals.emergency_fund_target": money("goals", 0.5, {}, 10_000_000 * EUR),

  "risk.tolerance": { section: "risk", type: "enum", options: RISK_TOLERANCES, weight: 1 },
  "risk.horizon_years": { section: "risk", type: "integer", min: 1, max: 60, weight: 0.5 },
} as const satisfies Record<string, FieldDef>;

export type PassportFieldKey = keyof typeof PASSPORT_FIELDS;
export const PASSPORT_FIELD_KEYS = Object.keys(PASSPORT_FIELDS) as PassportFieldKey[];

export type FieldValue = number | string | boolean;

export type PassportFieldRecord = {
  value: FieldValue;
  source: FieldSource;
  /** ISO date (YYYY-MM-DD) the value was true as of. */
  as_of: string;
  confidence: Confidence;
  document_id?: string;
};

export type PassportFields = Partial<Record<PassportFieldKey, PassportFieldRecord>>;

export function fieldDef(key: PassportFieldKey): FieldDef {
  return PASSPORT_FIELDS[key];
}

export function fieldsInSection(section: PassportSection): PassportFieldKey[] {
  return PASSPORT_FIELD_KEYS.filter((k) => PASSPORT_FIELDS[k].section === section);
}

export function isPassportFieldKey(key: string): key is PassportFieldKey {
  return Object.prototype.hasOwnProperty.call(PASSPORT_FIELDS, key);
}

/** Typed getters so agents never have to cast. */
export function numberField(fields: PassportFields, key: PassportFieldKey): number | undefined {
  const v = fields[key]?.value;
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

export function boolField(fields: PassportFields, key: PassportFieldKey): boolean | undefined {
  const v = fields[key]?.value;
  return typeof v === "boolean" ? v : undefined;
}

export function stringField(fields: PassportFields, key: PassportFieldKey): string | undefined {
  const v = fields[key]?.value;
  return typeof v === "string" ? v : undefined;
}

const IN_WORK = new Set(["permanent", "temporary", "civil_servant", "self_employed"]);

/** Whether a field makes sense for this person: months in the job, only with a job. */
export function appliesTo(key: PassportFieldKey, f: PassportFields): boolean {
  const status = stringField(f, "employment.status");
  return key !== "employment.tenure_months" || status === undefined || IN_WORK.has(status);
}
