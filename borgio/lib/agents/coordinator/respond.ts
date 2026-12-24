/**
 * The Coordinator: turns one inbound message into either a mission (handed to
 * the specialist agents through the engine) or a direct answer. Channel
 * agnostic: the in-app chat and the WhatsApp webhook both call `respond()`.
 */
import { LLM_INTENTS } from "@/lib/llm/intents";
import { fmt, getMessages, lookup } from "../../i18n";
import { extractEuroAmounts } from "../../i18n/parse";
import { amountWasStated } from "../../llm/guard";
import { DEFAULT_ASSUMPTIONS } from "../../calculators/assumptions";
import { compareFixedVariable, effectiveTermYears, purchaseCash } from "../../calculators/mortgage";
import { requiredDocuments } from "../../calculators/readiness";
import { formatEUR, formatPercent } from "../../i18n/format";
import { numberField, stringField } from "../../passport/fields";
import { startMission, tick, type EngineDeps } from "../engine";
import type { JsonObject, MissionKind, MissionSource } from "../types";
import type { NextStep } from "../../next-step";
import { nextStepText } from "../../next-step-text";
import type { PlanView } from "../../plan/state";
import { planSummary } from "../../plan/summary";
import { classifyIntent, SUGGESTED_PROMPTS, type Intent } from "./intents";

export type LlmClassifier = (text: string) => Promise<{ intent: (typeof LLM_INTENTS)[number]; amount_eur: number | null } | null>;

/** Where the user stands: the same next step home shows, and the latest plan, running or finished. */
export type UserStatus = { step: NextStep; targetPriceCents?: number; plan: PlanView | null };

export type RespondResult = { kind: Intent["kind"]; missionId?: string };

function fromLlm(r: Awaited<ReturnType<LlmClassifier>>, text: string): Intent {
  if (!r) return { kind: "unknown" };
  const stated = extractEuroAmounts(text);
  const cents = r.amount_eur !== null ? Math.round(r.amount_eur * 100) : null;
  const amount = cents !== null && amountWasStated(cents, stated) ? cents : undefined;
  switch (r.intent) {
    case "home_affordability":
    case "deposit_needed":
      return { kind: r.intent, ...(amount ? { priceCents: amount } : {}) };
    case "cut_spending":
      return { kind: "cut_spending", targetMonthlyCents: amount ?? 20_000 };
    case "emergency_fund":
      return { kind: "emergency_fund", targetCents: amount ?? 1_000_000 };
    default:
      return { kind: r.intent };
  }
}

const MISSION_FOR: Partial<Record<Intent["kind"], MissionKind>> = {
  home_affordability: "home_affordability",
  deposit_needed: "deposit_needed",
  mortgage_readiness: "mortgage_readiness",
  mortgage_ready_90: "mortgage_ready_90",
  cut_spending: "cut_spending",
  emergency_fund: "emergency_fund",
};

function missionInputs(intent: Intent): JsonObject {
  switch (intent.kind) {
    case "home_affordability":
    case "deposit_needed":
      return intent.priceCents ? { priceCents: intent.priceCents } : {};
    case "cut_spending":
      return { targetMonthlyCents: intent.targetMonthlyCents };
    case "emergency_fund":
      return { targetCents: intent.targetCents };
    default:
      return {};
  }
}

export async function respond(
  deps: EngineDeps,
  userId: string,
  text: string,
  opts: { source: Extract<MissionSource, "chat" | "whatsapp">; classifyWithLlm?: LlmClassifier; pendingApprovals?: () => Promise<{ id: string; missionId: string | null; action: string }[]>; status?: () => Promise<UserStatus> },
): Promise<RespondResult> {
  let intent = classifyIntent(text);
  if (intent.kind === "unknown" && opts.classifyWithLlm) intent = fromLlm(await opts.classifyWithLlm(text), text);

  const missionKind = MISSION_FOR[intent.kind];
  if (missionKind) {
    const mission = await startMission(deps, userId, missionKind, missionInputs(intent), opts.source);
    await tick(deps, userId, mission.id);
    return { kind: intent.kind, missionId: mission.id };
  }

  const data = await deps.store.loadData(userId);
  const m = getMessages(data.locale);

  if (intent.kind === "documents") {
    const missing = requiredDocuments(stringField(data.passport, "employment.status")).filter((d) => !data.documentTypes.includes(d));
    await deps.store.audit(userId, { actor: "agent", agent: "documents", event: "step.completed", details: { step: "checklist" } });
    await deps.store.postChat(userId, {
      agent: "documents",
      body: missing.length
        ? fmt(m.agentChat.documents, { count: missing.length, list: missing.map((d) => lookup(m, `docTypes.${d}`)).join(", ") })
        : m.agentChat.documentsNone,
      card: { type: "documents", missing },
      missionId: null,
    });
    return { kind: "documents" };
  }

  if (intent.kind === "mortgage_payment") {
    // Answered straight from the calculators: no mission, nothing to approve.
    const a = deps.assumptions ?? DEFAULT_ASSUMPTIONS;
    const L = data.locale;
    const target = numberField(data.passport, "goals.target_home_price");
    const price = intent.amountCents ? (intent.amountIsPrice ? intent.amountCents : undefined) : target;
    const loan = intent.amountCents && !intent.amountIsPrice ? intent.amountCents : price ? purchaseCash(price, a).loanCents : undefined;
    if (!loan) {
      await deps.store.postChat(userId, { agent: "mortgage", body: m.agentChat.paymentAsk, card: null, missionId: null });
      return { kind: "mortgage_payment" };
    }
    const years = effectiveTermYears(a.defaultTermYears, numberField(data.passport, "personal.age"), a);
    const c = compareFixedVariable(loan, years, a);
    const payment = fmt(m.agentChat.payment, {
      loan: formatEUR(loan, L),
      years,
      fixedRate: formatPercent(a.fixedRate, L, 2),
      fixed: formatEUR(c.fixed.monthlyPaymentCents, L),
      euribor: formatPercent(a.euribor12m, L, 2),
      spread: formatPercent(a.variableSpread, L, 2),
      variable: formatEUR(c.variable.monthlyPaymentCents, L),
      stressed: formatEUR(c.variableStressed.monthlyPaymentCents, L),
      delta: Math.round(a.stressRateDelta * 100),
    });
    const body = price
      ? `${fmt(m.agentChat.paymentForPrice, { price: formatEUR(price, L), loan: formatEUR(loan, L), ltv: formatPercent(a.maxLtv, L, 0) })} ${payment}`
      : payment;
    await deps.store.postChat(userId, { agent: "mortgage", body, card: null, missionId: null });
    return { kind: "mortgage_payment" };
  }

  if (intent.kind === "thanks") {
    await deps.store.postChat(userId, { agent: "coordinator", body: m.agentChat.thanks, card: null, missionId: null });
    return { kind: "thanks" };
  }

  const status = intent.kind === "next_step" || intent.kind === "progress" ? await opts.status?.() : undefined;
  if (status && intent.kind === "progress" && status.plan) {
    await deps.store.postChat(userId, { agent: "coordinator", body: planSummary(status.plan, m, data.locale), card: { type: "open", screen: "plan" }, missionId: null });
    return { kind: "progress" };
  }
  if (status && status.step.kind !== "approve") {
    const { title, body } = nextStepText(status.step, m, data.locale, status.targetPriceCents);
    await deps.store.postChat(userId, {
      agent: "coordinator",
      body: [intent.kind === "progress" ? m.planSummary.none : "", `${title}${/[.?!]$/.test(title) ? "" : "."} ${body}`].filter(Boolean).join("\n\n"),
      card: status.step.kind === "all_set" ? null : { type: "open", screen: "home" },
      missionId: null,
    });
    return { kind: intent.kind };
  }

  // The next thing to do is an approval: here it is, ready to decide.
  if (intent.kind === "approvals" || status) {
    const pending = (await opts.pendingApprovals?.()) ?? [];
    if (!pending.length) {
      await deps.store.postChat(userId, { agent: "coordinator", body: m.missionControl.approvalsEmpty, card: null, missionId: null });
    }
    for (const a of pending.slice(0, 5)) {
      await deps.store.postChat(userId, {
        agent: "coordinator",
        body: fmt(m.agentChat.approvalRequested, { action: lookup(m, `approvalActions.${a.action}`) }),
        card: a.missionId ? { type: "approval", approvalId: a.id, missionId: a.missionId, action: a.action as never } : null,
        missionId: a.missionId,
      });
    }
    return { kind: intent.kind };
  }

  await deps.store.postChat(userId, {
    agent: "coordinator",
    body: m.agentChat.help,
    card: { type: "suggestions", prompts: [...SUGGESTED_PROMPTS[data.locale]] },
    missionId: null,
  });
  return { kind: intent.kind };
}
