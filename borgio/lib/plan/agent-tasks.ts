/**
 * What each agent does when its plan task falls due (DECISIONS.md D40). Pure:
 * every figure comes from a calculator. The result is stored as data and
 * turned into a sentence when it's shown, so it follows the viewer's language.
 */
import { DEFAULT_ASSUMPTIONS, type MortgageAssumptions } from "../calculators/assumptions";
import { compareFixedVariable, effectiveTermYears, purchaseCash } from "../calculators/mortgage";
import { mortgageReadiness, requiredDocuments } from "../calculators/readiness";
import type { AgentId, Capability, EngineData, JsonObject } from "../agents/types";
import { arr, emergencyReserve, num, optNum, str } from "../agents/missions/shared";
import { fmt, lookup, type Messages } from "../i18n";
import { formatDate, formatEUR } from "../i18n/format";
import type { Locale } from "../i18n/types";
import { completeness } from "../passport/completeness";
import { boolField, numberField, stringField } from "../passport/fields";

/** What an agent is waiting for. The user can give it from the plan. */
export type Need = "permission" | "savings" | "costs" | "data" | "price";

export type AgentTaskContext = {
  data: EngineData;
  /** From the mission's result: where the user started. */
  plan: JsonObject;
  today: string;
  /** Whether there's a "Recortar gastos" mission open, or one started since the plan began. */
  cutsStarted: boolean;
  assumptions?: MortgageAssumptions;
};
export type AgentTaskOutcome = {
  /** "waiting": it needs something from the user, and tries again each time. */
  status: "done" | "waiting";
  result: JsonObject & { outcome: string; need?: Need };
  /** Start this mission; it asks for its own approval. */
  startCuts?: { targetMonthlyCents: number };
};

/** A savings figure older than this says nothing about the last month. */
const FRESH_DAYS = 14;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

const done = (outcome: string, extra: JsonObject = {}): AgentTaskOutcome => ({ status: "done", result: { outcome, ...extra } });
export const waiting = (need: Need, extra: JsonObject = {}): AgentTaskOutcome => ({ status: "waiting", result: { outcome: `need_${need}`, need, ...extra } });
/** A later task of the same kind is due too, so it does the work of this one. */
export const superseded: AgentTaskOutcome = done("superseded");

type AgentTask = { agent: AgentId; capability: Capability; run: (params: JsonObject, ctx: AgentTaskContext) => AgentTaskOutcome };

/** The date of the savings figure, if it's too old to say how someone is doing. */
function staleSavings({ data, today }: AgentTaskContext): string | null {
  const asOf = data.passport["accounts.liquid_savings"]?.as_of.slice(0, 10);
  return asOf && daysBetween(asOf, today) > FRESH_DAYS ? asOf : null;
}

const DAYS_IN_MONTH = 365.25 / 12;

function readiness(ctx: AgentTaskContext) {
  return mortgageReadiness({
    fields: ctx.data.passport,
    documentTypes: ctx.data.documentTypes,
    emergencyReserveCents: emergencyReserve(ctx.data),
    assumptions: ctx.assumptions ?? DEFAULT_ASSUMPTIONS,
  });
}

export const AGENT_TASKS: Partial<Record<string, AgentTask>> = {
  trackDocs: {
    agent: "documents",
    capability: "request_documents",
    run: (_p, { data }) => {
      const missing = requiredDocuments(stringField(data.passport, "employment.status")).filter((d) => !data.documentTypes.includes(d));
      return missing.length ? done("docs_missing", { docs: missing }) : done("docs_ok");
    },
  },
  runCutSpending: {
    agent: "savings",
    capability: "propose_actions",
    run: (p, ctx) => {
      if (ctx.cutsStarted) return done("cuts_exist");
      const variable = numberField(ctx.data.passport, "expenses.discretionary_monthly");
      if (ctx.data.recurringCosts.length === 0 && !variable) return variable === 0 ? done("cuts_none") : waiting("costs");
      return { ...done("cuts_started"), startCuts: { targetMonthlyCents: optNum(p, "amount") ?? 20_000 } };
    },
  },
  checkSavings: {
    agent: "savings",
    capability: "read_passport",
    run: (p, ctx) => {
      const rec = ctx.data.passport["accounts.liquid_savings"];
      const start = optNum(ctx.plan, "startingSavingsCents");
      if (!rec || start === null) return waiting("data");
      const stale = staleSavings(ctx);
      if (stale) return waiting("savings", { asOf: stale });
      const asOf = rec.as_of.slice(0, 10);
      const saved = (numberField(ctx.data.passport, "accounts.liquid_savings") ?? 0) - start;
      // The plan sets an amount for each four weeks. What to expect depends on the day of the figure, not on today.
      const planned = num(p, "amount");
      const monthly = Math.round(planned / Math.max(1, num(p, "week") / 4));
      const days = Math.max(0, daysBetween(str(ctx.plan, "startedOn") ?? asOf, asOf));
      const expected = Math.max(1_000, Math.min(planned, Math.floor((monthly * days) / DAYS_IN_MONTH / 1_000) * 1_000));
      const facts = { asOf, monthlyCents: monthly, expectedCents: expected };
      if (saved >= expected) return done("savings_ok", { ...facts, savedCents: saved });
      if (saved > 0) return done("savings_behind", { ...facts, savedCents: saved });
      return saved === 0 ? done("savings_same", facts) : done("savings_down", { ...facts, downCents: -saved });
    },
  },
  compareRates: {
    agent: "mortgage",
    capability: "read_passport",
    run: (_p, ctx) => {
      const a = ctx.assumptions ?? DEFAULT_ASSUMPTIONS;
      const { targetPriceCents: price, assessable } = readiness(ctx);
      if (price === null) return waiting(assessable ? "price" : "data");
      const loan = purchaseCash(price, a).loanCents;
      const c = compareFixedVariable(loan, effectiveTermYears(a.defaultTermYears, numberField(ctx.data.passport, "personal.age"), a), a);
      return done("rates", {
        loanCents: loan,
        fixedCents: c.fixed.monthlyPaymentCents,
        variableCents: c.variable.monthlyPaymentCents,
        stressedCents: c.variableStressed.monthlyPaymentCents,
        deltaPoints: Math.round(a.stressRateDelta * 100),
      });
    },
  },
  reviewInsurance: {
    agent: "insurance",
    capability: "read_passport",
    // An approved plan means they're buying, whatever the timing they first gave.
    run: (_p, { data }) => {
      const gaps = [
        ...(boolField(data.passport, "insurance.home") === true ? [] : ["home_for_mortgage"]),
        ...(boolField(data.passport, "insurance.life") === true ? [] : ["life_for_mortgage"]),
      ];
      return gaps.length ? done("insurance_gaps", { gaps }) : done("insurance_ok");
    },
  },
  prepareSummary: {
    agent: "passport",
    capability: "prepare_sharing",
    run: (_p, { data }) => {
      const c = completeness(data.passport);
      return done("summary_ready", { score: c.score, verified: c.verifiedScore });
    },
  },
  finalCheck: {
    agent: "mortgage",
    capability: "read_passport",
    run: (_p, ctx) => {
      const stale = staleSavings(ctx);
      if (stale) return waiting("savings", { asOf: stale });
      const r = readiness(ctx);
      if (!r.assessment || r.targetPriceCents === null) return waiting(r.assessable ? "price" : "data");
      // The verdict looks at cash and payments. No job, or unpaid debts, stop a mortgage too.
      const blockers = r.gaps.filter((g) => g.severity === "blocker");
      const verdict = blockers.length > 0 ? "not_yet" : r.verdict === "ready" ? "ready" : "stretch";
      return done(`final_${verdict}`, {
        score: r.score,
        startScore: optNum(ctx.plan, "score"),
        priceCents: r.targetPriceCents,
        gaps: [...blockers, ...r.gaps.filter((g) => g.severity !== "blocker")].slice(0, 3).map((g) => g.kind),
        cashGapCents: r.assessment.cashGapCents,
      });
    },
  },
};

/** Documents uploaded since the agent looked aren't missing any more. */
export function upToDate(result: JsonObject | null, documentTypes: readonly string[]): JsonObject | null {
  if (result?.outcome !== "docs_missing") return result;
  const docs = arr(result, "docs").filter((d) => !documentTypes.includes(String(d)));
  return docs.length ? { ...result, docs } : { on: result.on ?? null, outcome: "docs_ok" };
}

/** One sentence on what an agent found, in the viewer's language. */
export function agentResultText(result: JsonObject, m: Messages, locale: Locale): string {
  const t = m.planResults;
  const outcome = str(result, "outcome") ?? "";
  const eur = (k: string) => formatEUR(num(result, k), locale);
  // Results stay in the database: one from before a change here must not break the page it's on.
  const day = str(result, "asOf") ?? str(result, "on");
  const date = day ? formatDate(day, locale) : "—";
  switch (outcome) {
    case "docs_missing": {
      const docs = arr(result, "docs").map((d) => lookup(m, `docTypes.${String(d)}`));
      return fmt(docs.length === 1 ? t.docs_missing_one : t.docs_missing, { count: docs.length, list: docs.join(", ") });
    }
    case "savings_ok":
    case "savings_behind":
    case "savings_same":
    case "savings_down": {
      const text = fmt(t[outcome], { date, saved: eur("savedCents"), down: eur("downCents"), monthly: eur("monthlyCents"), expected: eur("expectedCents") });
      // One transfer still to go out explains a month's shortfall, not more.
      const oneTransfer = num(result, "expectedCents") - num(result, "savedCents") <= num(result, "monthlyCents");
      return (outcome === "savings_behind" || outcome === "savings_same") && oneTransfer ? `${text} ${t.savings_transfer}` : text;
    }
    case "need_savings":
      return fmt(t.need_savings, { date });
    case "rates": {
      const about = (k: string) => formatEUR(Math.round(num(result, k) / 100) * 100, locale);
      return fmt(t.rates, { loan: eur("loanCents"), fixed: about("fixedCents"), variable: about("variableCents"), stressed: about("stressedCents"), delta: num(result, "deltaPoints") });
    }
    case "insurance_gaps":
      return arr(result, "gaps").map((g) => lookup(m, `insurance.gaps.${String(g)}`)).join(" ");
    case "summary_ready":
      return fmt(t.summary_ready, { score: num(result, "score"), verified: num(result, "verified") });
    case "final_ready":
    case "final_stretch":
    case "final_not_yet": {
      const start = optNum(result, "startScore");
      const score = fmt(start === null ? t.final_score : t.final_score_since, { score: num(result, "score"), start: start ?? 0 });
      const todo = arr(result, "gaps").map((g) => fmt(lookup(m, `planResults.fix.${String(g)}`), { amount: eur("cashGapCents") }));
      const before = todo.length ? ` ${fmt(t.finalBefore, { todo: new Intl.ListFormat(locale, { type: "conjunction" }).format(todo) })}` : "";
      return `${score} ${fmt(t[outcome], { price: eur("priceCents") })}${before}`;
    }
    default: {
      const text = t[outcome as keyof typeof t];
      return typeof text === "string" ? text : "";
    }
  }
}
