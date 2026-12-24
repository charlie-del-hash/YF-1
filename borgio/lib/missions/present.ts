/**
 * Turns stored step outputs, evidence and results into display strings.
 * Pure: used by server components and client components alike.
 */
import { arr, num, optNum, str } from "@/lib/agents/missions/shared";
import type { Evidence, JsonObject, MissionStatus, StepRecord } from "@/lib/agents/types";
import { fmt, lookup, type Messages } from "@/lib/i18n";
import { formatDate, formatEUR, formatPercent } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/types";
import { PASSPORT_FIELDS, type PassportFieldKey } from "@/lib/passport/fields";

export function formatFieldValue(key: PassportFieldKey, value: unknown, m: Messages, locale: Locale): string {
  const def = PASSPORT_FIELDS[key];
  if (value === undefined || value === null) return "—";
  switch (def.type) {
    case "money":
      return typeof value === "number" ? formatEUR(value, locale) : "—";
    case "integer":
      return String(value);
    case "boolean":
      return value === true ? m.common.yes : m.common.no;
    case "enum":
      return lookup(m, `options.${String(value)}`);
  }
}

export function evidenceLine(e: Evidence, m: Messages, locale: Locale): string {
  switch (e.kind) {
    case "passport_field":
      return `${lookup(m, `fields.${e.field}`)} · ${lookup(m, `confidence.${e.confidence}`)} · ${lookup(m, `sources.${e.source}`)} · ${fmt(m.evidence.asOf, { date: formatDate(e.as_of, locale) })}`;
    case "missing_field":
      return fmt(m.evidence.missing, { field: lookup(m, `fields.${e.field}`) });
    case "calculator":
      return fmt(m.evidence.calculator, { name: lookup(m, `evidence.calculators.${e.name}`) });
    case "assumption": {
      const isAge = e.key === "maxAgeAtEnd" || e.key === "defaultTermYears";
      return fmt(m.evidence.assumption, { name: lookup(m, `evidence.assumptions.${e.key}`), value: isAge ? String(e.value) : formatPercent(e.value, locale, 2) });
    }
    case "purchase_tax":
      return fmt(m.evidence.purchaseTax, { region: lookup(m, `options.${e.region}`), amount: formatEUR(e.amountCents, locale) });
    case "other_costs":
      return fmt(m.evidence.otherCosts, { amount: formatEUR(e.amountCents, locale) });
    case "document":
      return fmt(e.present ? m.evidence.documentPresent : m.evidence.documentMissing, { doc: lookup(m, `docTypes.${e.docType}`) });
    case "recurring_cost":
      return fmt(m.evidence.cost, {
        name: e.name,
        amount: `${formatEUR(e.amountCents, locale)}${e.frequency === "yearly" ? m.common.perYear : m.common.perMonth}`,
      });
  }
}

const verdictLabel = (v: string | null, m: Messages) =>
  v === "ready" ? m.mortgage.verdictReady : v === "stretch" ? m.mortgage.verdictStretch : m.mortgage.verdictNotYet;

/** What a mission is really waiting for: the user, a permission, the pause switch, or the agents. Null once it's finished. */
export function missionNote(status: MissionStatus, paused: boolean, m: Messages): string | null {
  const t = m.missionUi;
  switch (status) {
    case "completed":
      return null;
    case "failed":
    case "cancelled":
      return t.failedNotice;
    case "waiting_approval":
      return t.proposalReady;
    case "blocked":
      return paused ? t.pausedNotice : t.blockedNotice;
    default:
      return paused ? t.pausedNotice : t.working;
  }
}

/** One line describing what a finished step found. */
export function stepSummary(step: StepRecord, m: Messages, locale: Locale): string | null {
  const o = step.output;
  if (!o) return null;
  const s = m.stepSummaries;
  const eur = (c: number) => formatEUR(c, locale);
  const pct = (x: number | null) => (x === null ? "—" : formatPercent(x, locale));
  const decision = str(o, "decision");
  if (decision) return fmt(s.decision, { decision: decision === "approved" ? m.stepStatus.approved : m.stepStatus.rejected });

  switch (step.key) {
    case "gather":
      if (arr(o, "missing").length) return fmt(s.gatherMissing, { count: arr(o, "missing").length });
      return fmt(s.gather, { income: eur(num(o, "incomeCents")), available: eur(num(o, "availableCents")), debts: eur(num(o, "debtsCents")) });
    case "cash":
      if (str(o, "status") === "needs_price") return null;
      return fmt(s.cash, { deposit: eur(num(o, "depositCents")), costs: eur(num(o, "costsCents")), cash: eur(num(o, "cashNeededCents")) });
    case "payment":
      return fmt(s.payment, { payment: eur(num(o, "monthlyPaymentCents")), dti: pct(optNum(o, "debtToIncome")), stress: pct(optNum(o, "stressDebtToIncome")) });
    case "verdict":
      return fmt(s.verdict, { verdict: verdictLabel(str(o, "verdict"), m) });
    case "docs":
      return fmt(s.docs, { have: arr(o, "required").length - arr(o, "missing").length, total: arr(o, "required").length });
    case "readiness":
    case "assess":
      return fmt(s.score, { score: num(o, "score") });
    case "capacity":
      return fmt(s.capacity, { surplus: eur(num(o, "surplusCents")), cuts: eur(num(o, "potentialCutsMonthlyCents")) });
    case "plan": {
      if (!("weeks" in o)) return savingsPlanSummary(o, m, locale);
      const weeks = arr(o, "weeks").length;
      const monthly = num(o, "monthlySavingNeededCents");
      if (o.reachable === false) return fmt(s.planNoGap, { weeks });
      return monthly > 0 ? fmt(s.plan, { weeks, monthly: eur(monthly) }) : fmt(s.planNoGap, { weeks });
    }
    case "route":
      return s.route;
    case "kickoff":
      return s.kickoff;
    case "scan":
      return fmt(s.scan, { count: num(o, "count"), total: eur(num(o, "monthlyTotalCents")) });
    case "cuts":
      return fmt(s.cuts, { count: arr(o, "actions").length, total: eur(num(o, "totalMonthlyCents")) });
    case "tasks":
      return o.activated === true ? fmt(s.tasks, { count: num(o, "tasks") }) : s.notApplied;
    case "apply":
      return o.applied === true ? s.applied : s.notApplied;
    case "goal":
      return o.committed === true ? s.goal : s.noGoal;
    case "approve":
    case "commit":
    case "activate":
    case "consent":
      return o.skipped === true ? s.skipped : null;
    case "checklist":
      return fmt(s.checklist, { count: arr(o, "missing").length });
    case "request":
      return fmt(s.requested, { count: arr(o, "requested").length });
    case "prepare":
      return fmt(s.prepare, { score: num(o, "score"), fields: num(o, "fields") });
    case "share":
      return o.simulated === true ? s.shared : s.notShared;
    default:
      return null;
  }
}

/** Savings mission "plan" step shares a key with the mortgage plan; disambiguate by shape. */
export function savingsPlanSummary(o: JsonObject, m: Messages, locale: Locale): string {
  if (num(o, "monthlyCents") === 0) return m.stepSummaries.emergencyNoMargin;
  return fmt(m.stepSummaries.emergency, { monthly: formatEUR(num(o, "monthlyCents"), locale), months: String(num(o, "monthsToGoal")) });
}
