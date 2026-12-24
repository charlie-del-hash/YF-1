/**
 * Lucía Martín — the fictional demo profile. Everything here is invented and
 * labelled as demo data wherever it is shown.
 *
 * This file is the single source of truth. `pnpm db:seed:gen` writes it into
 * `supabase/seed.sql` (table `demo.template`), and `start_demo()` copies it
 * into the rows of each anonymous demo visitor. Engine tests use it directly.
 *
 * The numbers are chosen so the story works: a €220,000 home in Madrid needs
 * €59,400 in cash (20% deposit, Madrid's 6% transfer tax and €2,200 of other
 * costs). Lucía has €57,900 put aside for it, so she is €1,500 short. Her
 * normal surplus (€360/month) does not close that in 90 days; after the "Cut
 * €200/month" mission it does. She is 41, so that no reduced rate for young
 * buyers would change the figure.
 */

import type { PassportFieldKey, PassportFieldRecord } from "../passport/fields";

const e = (euros: number) => Math.round(euros * 100);

type TemplateField = Omit<PassportFieldRecord, "as_of"> & { as_of_days_ago: number };

export const DEMO_TEMPLATE_VERSION = 2;

export const LUCIA_PASSPORT: Partial<Record<PassportFieldKey, TemplateField>> = {
  "personal.age": { value: 41, source: "demo", confidence: "self_reported", as_of_days_ago: 40 },
  "personal.region": { value: "madrid", source: "demo", confidence: "self_reported", as_of_days_ago: 40 },
  "personal.household_size": { value: 1, source: "demo", confidence: "self_reported", as_of_days_ago: 40 },
  "personal.dependents": { value: 0, source: "demo", confidence: "self_reported", as_of_days_ago: 40 },

  "employment.status": { value: "permanent", source: "demo", confidence: "self_reported", as_of_days_ago: 40 },
  "employment.tenure_months": { value: 48, source: "demo", confidence: "self_reported", as_of_days_ago: 40 },
  "employment.net_monthly_income": {
    value: e(2650),
    source: "demo",
    confidence: "document_verified",
    as_of_days_ago: 12,
  },

  "expenses.essential_monthly": { value: e(1490), source: "demo", confidence: "self_reported", as_of_days_ago: 30 },
  "expenses.discretionary_monthly": { value: e(620), source: "demo", confidence: "self_reported", as_of_days_ago: 30 },
  "expenses.current_rent": { value: e(950), source: "demo", confidence: "self_reported", as_of_days_ago: 30 },

  "accounts.liquid_savings": { value: e(60900), source: "demo", confidence: "bank_verified", as_of_days_ago: 3 },
  "accounts.bank_count": { value: 2, source: "demo", confidence: "self_reported", as_of_days_ago: 40 },

  "debts.monthly_payments": { value: e(180), source: "demo", confidence: "self_reported", as_of_days_ago: 30 },
  "debts.outstanding_total": { value: e(4300), source: "demo", confidence: "self_reported", as_of_days_ago: 30 },
  "debts.missed_payments": { value: false, source: "demo", confidence: "self_reported", as_of_days_ago: 30 },

  "investments.portfolio_value": { value: e(6200), source: "demo", confidence: "self_reported", as_of_days_ago: 20 },
  "investments.pension_value": { value: e(3100), source: "demo", confidence: "self_reported", as_of_days_ago: 20 },

  "property.owns_home": { value: false, source: "demo", confidence: "self_reported", as_of_days_ago: 40 },

  "insurance.life": { value: false, source: "demo", confidence: "self_reported", as_of_days_ago: 40 },
  "insurance.home": { value: false, source: "demo", confidence: "self_reported", as_of_days_ago: 40 },
  "insurance.health": { value: true, source: "demo", confidence: "self_reported", as_of_days_ago: 40 },

  "goals.home_intent": { value: "within_12_months", source: "demo", confidence: "self_reported", as_of_days_ago: 40 },
  "goals.target_home_price": { value: e(220000), source: "demo", confidence: "self_reported", as_of_days_ago: 40 },
  "goals.emergency_fund_target": { value: e(10000), source: "demo", confidence: "self_reported", as_of_days_ago: 40 },

  "risk.tolerance": { value: "medium", source: "demo", confidence: "self_reported", as_of_days_ago: 40 },
  "risk.horizon_years": { value: 15, source: "demo", confidence: "self_reported", as_of_days_ago: 40 },
};

export type TemplateRecurringCost = {
  name: string;
  category:
    | "streaming"
    | "music"
    | "software"
    | "gym"
    | "telecom"
    | "utilities"
    | "insurance"
    | "transport"
    | "delivery"
    | "shopping"
    | "loan"
    | "other";
  amount_cents: number;
  frequency: "monthly" | "yearly";
  essential: boolean;
};

export const LUCIA_RECURRING_COSTS: TemplateRecurringCost[] = [
  { name: "Netflix", category: "streaming", amount_cents: e(17.99), frequency: "monthly", essential: false },
  { name: "HBO Max", category: "streaming", amount_cents: e(10.99), frequency: "monthly", essential: false },
  { name: "Disney+", category: "streaming", amount_cents: e(9.99), frequency: "monthly", essential: false },
  { name: "Spotify", category: "music", amount_cents: e(11.99), frequency: "monthly", essential: false },
  { name: "Amazon Prime", category: "shopping", amount_cents: e(49.9), frequency: "yearly", essential: false },
  { name: "iCloud+", category: "software", amount_cents: e(2.99), frequency: "monthly", essential: false },
  { name: "Gimnasio", category: "gym", amount_cents: e(49.9), frequency: "monthly", essential: false },
  { name: "Glovo Prime", category: "delivery", amount_cents: e(5.99), frequency: "monthly", essential: false },
  { name: "Uber One", category: "transport", amount_cents: e(5.99), frequency: "monthly", essential: false },
  { name: "Fibra + móvil", category: "telecom", amount_cents: e(72), frequency: "monthly", essential: true },
  { name: "Luz y gas", category: "utilities", amount_cents: e(78), frequency: "monthly", essential: true },
  { name: "Seguro de salud", category: "insurance", amount_cents: e(54), frequency: "monthly", essential: true },
  { name: "Préstamo coche", category: "loan", amount_cents: e(180), frequency: "monthly", essential: true },
];

export type TemplateGoal = {
  kind: "emergency_fund" | "home_deposit" | "custom";
  name_es: string;
  name_en: string;
  target_cents: number;
  saved_cents: number;
  monthly_contribution_cents: number;
};

export const LUCIA_GOALS: TemplateGoal[] = [
  {
    kind: "home_deposit",
    name_es: "Entrada y gastos de la casa",
    name_en: "Home deposit and costs",
    target_cents: e(59400),
    saved_cents: e(57900),
    monthly_contribution_cents: e(360),
  },
  {
    kind: "emergency_fund",
    name_es: "Fondo de emergencia",
    name_en: "Emergency fund",
    target_cents: e(10000),
    saved_cents: e(3000),
    monthly_contribution_cents: 0,
  },
];

/** Demo documents: generated as sample PDFs and uploaded when a demo starts. */
export const LUCIA_DOCUMENTS = [
  { doc_type: "payslip", file_name: "nomina-noviembre-DEMO.pdf", linked_field: "employment.net_monthly_income" },
] as const;

export const LUCIA_WELCOME = {
  es: "¡Hola, Lucía! Soy el Coordinador de Borgio. Ya tengo tu Pasaporte Financiero cargado (son datos de ejemplo). Pregúntame, por ejemplo, «¿Puedo comprar una casa de 220.000 €?» y verás a los agentes trabajar.",
  en: "Hi Lucía! I'm Borgio's Coordinator. Your Financial Passport is loaded (it's sample data). Ask me something like \"Can I buy a €220,000 home?\" and watch the agents work.",
};

export const DEMO_TEMPLATE = {
  version: DEMO_TEMPLATE_VERSION,
  profile: { display_name: "Lucía Martín" },
  passport: LUCIA_PASSPORT,
  recurring_costs: LUCIA_RECURRING_COSTS,
  goals: LUCIA_GOALS,
  connected_apps: [
    { app_key: "bank_psd2", preview_enabled: false },
    { app_key: "uber", preview_enabled: false },
    { app_key: "glovo", preview_enabled: false },
  ],
  welcome: LUCIA_WELCOME,
};

/** Today's version of the passport (as_of resolved), for tests and previews. */
export function luciaPassportAsOf(today: Date): Partial<Record<PassportFieldKey, PassportFieldRecord>> {
  const out: Partial<Record<PassportFieldKey, PassportFieldRecord>> = {};
  for (const [key, rec] of Object.entries(LUCIA_PASSPORT) as [PassportFieldKey, TemplateField][]) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - rec.as_of_days_ago);
    const { as_of_days_ago: _drop, ...rest } = rec;
    void _drop;
    out[key] = { ...rest, as_of: d.toISOString().slice(0, 10) };
  }
  return out;
}
