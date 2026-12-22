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
export type Need = "permission" | "savings" | "costs" | "data";

export type AgentTaskContext = {
  data: EngineData;
  /** From the mission's result: where the user started. */
  plan: JsonObject;
  today: string;
  /** Whether a "Recortar gastos" mission has been started since the plan began. */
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
      const hasSpending = ctx.data.recurringCosts.length > 0 || (numberField(ctx.data.passport, "expenses.discretionary_monthly") ?? 0) > 0;
      if (!hasSpending) return waiting("costs");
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
      const asOf = rec.as_of.slice(0, 10);
      if (daysBetween(asOf, ctx.today) > FRESH_DAYS) return waiting("savings", { asOf });
      const saved = (numberField(ctx.data.passport, "accounts.liquid_savings") ?? 0) - start;
      const target = num(p, "amount");
      if (saved === 0) return done("savings_same", { targetCents: target });
      if (saved < 0) return done("savings_down", { downCents: -saved, targetCents: target });
      return saved >= target ? done("savings_ok", { savedCents: saved }) : done("savings_behind", { savedCents: saved, targetCents: target, missingCents: target - saved });
    },
  },
  compareRates: {
    agent: "mortgage",
    capability: "read_passport",
    run: (_p, ctx) => {
      const a = ctx.assumptions ?? DEFAULT_ASSUMPTIONS;
      const price = readiness(ctx).targetPriceCents;
      if (price === null) return waiting("data");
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
      const r = readiness(ctx);
      if (!r.assessment || r.targetPriceCents === null) return waiting("data");
      return done(`final_${r.verdict ?? "not_yet"}`, {
        score: r.score,
        startScore: optNum(ctx.plan, "score"),
        priceCents: r.targetPriceCents,
        gaps: r.gaps.slice(0, 3).map((g) => g.kind),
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
  switch (outcome) {
    case "docs_missing": {
      const docs = arr(result, "docs").map((d) => lookup(m, `docTypes.${String(d)}`));
      return fmt(docs.length === 1 ? t.docs_missing_one : t.docs_missing, { count: docs.length, list: docs.join(", ") });
    }
    case "savings_ok":
      return fmt(t.savings_ok, { saved: eur("savedCents") });
    case "savings_behind":
      return fmt(t.savings_behind, { saved: eur("savedCents"), target: eur("targetCents"), missing: eur("missingCents") });
    case "savings_same":
      return fmt(t.savings_same, { target: eur("targetCents") });
    case "savings_down":
      return fmt(t.savings_down, { down: eur("downCents"), target: eur("targetCents") });
    case "need_savings":
      return fmt(t.need_savings, { date: formatDate(str(result, "asOf") ?? "", locale) });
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
      const gaps = arr(result, "gaps").map((g) => lookup(m, `gapKinds.${String(g)}`)).join(", ");
      return `${score} ${fmt(t[outcome], { price: eur("priceCents"), gaps })}`;
    }
    default:
      return outcome in t ? t[outcome as keyof typeof t] : "";
  }
}
