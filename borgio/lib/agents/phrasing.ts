/**
 * Scripted agent messages. Every number in them comes from a mission result
 * the calculators produced, formatted here. `facts` lists those formatted
 * values so an LLM rephrasing can be checked against them (lib/llm/guard.ts).
 */
import { fmt, getMessages, lookup, type Locale, type Messages } from "../i18n";
import { formatEUR, formatPercent } from "../i18n/format";
import { outOfReachText } from "../plan/text";
import type { ApprovalAction, JsonObject, MissionKind } from "./types";
import { arr, num, optNum, str } from "./missions/shared";

export type Phrased = { text: string; facts: string[] };

function join(parts: string[], facts: string[]): Phrased {
  return { text: parts.filter(Boolean).join(" "), facts };
}

export function phraseStarted(kind: MissionKind, inputs: JsonObject, locale: Locale): Phrased {
  const m = getMessages(locale);
  const price = optNum(inputs, "priceCents");
  const amount = optNum(inputs, "targetMonthlyCents") ?? optNum(inputs, "targetCents");
  const facts: string[] = [];
  const vars: Record<string, string> = {};
  if (price) facts.push((vars.price = formatEUR(price, locale)));
  if (kind === "cut_spending") facts.push((vars.amount = formatEUR(amount ?? 20000, locale)));
  if (kind === "emergency_fund") facts.push((vars.amount = formatEUR(amount ?? 1_000_000, locale)));
  if (kind === "home_affordability" && !price) vars.price = "—";
  return { text: fmt(m.agentChat.started[kind], vars), facts };
}

/** Which taxes the cash figure counts, and that they can be lower. */
function costsBasis(r: JsonObject, m: Messages, locale: Locale): Phrased {
  const t = m.agentChat;
  const region = str(r, "region");
  const tax = optNum(r, "taxCents");
  if (region && tax !== null) {
    const amount = formatEUR(tax, locale);
    return { text: fmt(t.costsTax, { region: lookup(m, `options.${region}`), tax: amount }), facts: [amount] };
  }
  const share = formatPercent(num(r, "costsCents") / Math.max(1, num(r, "priceCents")), locale);
  return { text: fmt(t.costsNoRegion, { pct: share }), facts: [share] };
}

export function phraseApproval(action: ApprovalAction, locale: Locale): Phrased {
  const m = getMessages(locale);
  return { text: fmt(m.agentChat.approvalRequested, { action: m.approvalActions[action] }), facts: [] };
}

/** The Coordinator's summary of a finished mission. */
export function phraseResult(kind: MissionKind, r: JsonObject, locale: Locale): Phrased {
  const m = getMessages(locale);
  const t = m.agentChat;
  const eur = (c: number) => formatEUR(c, locale);
  const pct = (x: number) => formatPercent(x, locale);

  const status = str(r, "status");
  if (status === "needs_data") return { text: fmt(t.needsData, { count: arr(r, "missing").length }), facts: [] };
  if (status === "needs_price") return { text: t.needsPrice, facts: [] };

  switch (kind) {
    case "home_affordability": {
      const v = {
        price: eur(num(r, "priceCents")),
        cash: eur(num(r, "cashNeededCents")),
        available: eur(num(r, "availableSavingsCents")),
        gap: eur(num(r, "cashGapCents")),
        payment: eur(num(r, "monthlyPaymentCents")),
        dti: pct(num(r, "debtToIncome")),
        stressDti: pct(num(r, "stressDebtToIncome")),
        max: eur(num(r, "maxPriceCents")),
      };
      const facts = Object.values(v);
      const verdict = str(r, "verdict");
      const reasons = arr(r, "reasons");
      const costs = costsBasis(r, m, locale);
      const withCosts = (text: string) => join([text, costs.text], [...facts, ...costs.facts]);
      if (verdict === "ready") return withCosts(fmt(t.affordReady, v));
      if (verdict === "stretch") return withCosts(fmt(t.affordStretch, v));
      if (reasons.includes("cash_gap")) return withCosts(fmt(t.affordNotYetCash, v));
      return { text: fmt(t.affordNotYetDti, v), facts };
    }
    case "deposit_needed": {
      const v = {
        price: eur(num(r, "priceCents")),
        deposit: eur(num(r, "depositCents")),
        costs: eur(num(r, "costsCents")),
        cash: eur(num(r, "cashNeededCents")),
        available: eur(num(r, "availableSavingsCents")),
        gap: eur(num(r, "cashGapCents")),
      };
      const costs = costsBasis(r, m, locale);
      return join([fmt(t.deposit, v), num(r, "cashGapCents") > 0 ? fmt(t.depositGap, v) : "", costs.text], [...Object.values(v), ...costs.facts]);
    }
    case "mortgage_readiness": {
      const gaps = arr(r, "gaps").map((g) => lookup(m, `gapKinds.${str(g as JsonObject, "kind")}`));
      const score = String(num(r, "score"));
      return gaps.length
        ? { text: fmt(t.readiness, { score, gaps: gaps.join(", ") }), facts: [score] }
        : { text: fmt(t.readinessNone, { score }), facts: [score] };
    }
    case "mortgage_ready_90": {
      const plan = (r.plan as JsonObject | null) ?? {};
      const weeks = String(arr(plan, "weeks").length);
      const monthly = num(plan, "monthlySavingNeededCents");
      const short = outOfReachText(plan, m);
      const head = short ? `${fmt(t.plan90NoGap, { weeks })} ${short.text}` : monthly > 0 ? fmt(t.plan90, { weeks, monthly: eur(monthly) }) : fmt(t.plan90NoGap, { weeks });
      const tail = r.activated === true ? t.planActivated : t.planNotActivated;
      return join([head, tail], [weeks, ...(short ? (short.fact ? [short.fact] : []) : [eur(monthly)])]);
    }
    case "cut_spending": {
      const total = eur(num(r, "totalMonthlyCents"));
      const target = eur(num(r, "targetMonthlyCents"));
      const count = String(arr(r, "actions").length);
      if (arr(r, "actions").length === 0) return { text: t.cutsNone, facts: [] };
      const head = r.reachedTarget === true ? fmt(t.cuts, { total, count }) : fmt(t.cutsShort, { total, target });
      return join([head, r.applied === true ? t.cutsApplied : r.declined === true ? t.rejected : r.outdated === true ? t.cutsOutdated : ""], [total, target, count]);
    }
    case "emergency_fund": {
      if (num(r, "remainingCents") === 0) return { text: t.emergencyDone, facts: [] };
      if (num(r, "monthlyCents") === 0) {
        const target = eur(num(r, "targetCents"));
        return { text: fmt(t.emergencyNoMargin, { target }), facts: [target] };
      }
      const v = {
        monthly: eur(num(r, "monthlyCents")),
        target: eur(num(r, "targetCents")),
        months: String(num(r, "monthsToGoal")),
        after: String(num(r, "startsAfterMonths")),
      };
      const head = num(r, "startsAfterMonths") > 0 ? fmt(t.emergencyAfterDeposit, v) : fmt(t.emergency, v);
      return join([head, r.committed === true ? t.emergencyCommitted : ""], Object.values(v));
    }
    case "document_collection": {
      const missing = arr(r, "missing").map((d) => lookup(m, `docTypes.${String(d)}`));
      return missing.length
        ? { text: fmt(t.documents, { count: missing.length, list: missing.join(", ") }), facts: [String(missing.length)] }
        : { text: t.documentsNone, facts: [] };
    }
    case "share_passport":
      return { text: r.approved === true ? t.shareSimulated : t.shareDeclined, facts: [] };
  }
}
