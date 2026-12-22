/**
 * Mortgage missions: "Can I buy a €X home?", "How much deposit do I need?",
 * "Am I ready for a mortgage?" and the flagship "Mortgage-ready in 90 days".
 */
import { affordability, assessPurchase } from "../../calculators/affordability";
import { purchaseCash, type PurchaseCash } from "../../calculators/mortgage";
import { mortgageReadiness, ninetyDayPlan, requiredDocuments, type Readiness } from "../../calculators/readiness";
import { findSpendingCuts } from "../../calculators/savings";
import { numberField, stringField } from "../../passport/fields";
import { todayMadrid } from "../../i18n/format";
import type { AgentId, Evidence, JsonObject, MissionDef, StepContext, StepDef, StepOutcome } from "../types";
import { arr, asJson, emergencyReserve, gatherFinancials, needsData, num, optNum, str } from "./shared";

const gatherStep: StepDef = {
  key: "gather",
  agent: "passport",
  kind: "gather",
  capability: "read_passport",
  run: (ctx): StepOutcome => gatherFinancials(ctx, undefined, ["personal.region"]),
};

type RateKey = Exclude<keyof StepContext["assumptions"], "region">;
const assumptionEvidence = (ctx: StepContext, keys: RateKey[]): Evidence[] =>
  keys.map((k) => ({ kind: "assumption", key: k, value: ctx.assumptions[k] }));

/** What the cash is made of: the region's tax and the other fees, or a flat share when the region isn't known. */
function cashEvidence(ctx: StepContext, cash: Pick<PurchaseCash, "taxCents" | "otherCostsCents"> | null): Evidence[] {
  const { region } = ctx.assumptions;
  if (!cash || !region || cash.taxCents === null || cash.otherCostsCents === null) return assumptionEvidence(ctx, ["maxLtv", "purchaseCostsRate"]);
  return [
    ...assumptionEvidence(ctx, ["maxLtv"]),
    { kind: "purchase_tax", region, amountCents: cash.taxCents },
    { kind: "other_costs", amountCents: cash.otherCostsCents },
  ];
}

function targetPrice(ctx: StepContext): number | null {
  const fromInput = optNum(ctx.inputs, "priceCents");
  if (fromInput && fromInput > 0) return fromInput;
  return numberField(ctx.data.passport, "goals.target_home_price") ?? null;
}

function baseInput(ctx: StepContext) {
  const g = ctx.outputs.gather;
  return {
    netMonthlyIncomeCents: num(g, "incomeCents"),
    monthlyDebtCents: num(g, "debtsCents"),
    availableSavingsCents: num(g, "availableCents"),
    annualRate: ctx.assumptions.fixedRate,
    termYears: num(g, "termYears") || ctx.assumptions.defaultTermYears,
    assumptions: ctx.assumptions,
  };
}

function readinessFor(ctx: StepContext, price: number | null): Readiness {
  return mortgageReadiness({
    fields: ctx.data.passport,
    documentTypes: ctx.data.documentTypes,
    emergencyReserveCents: emergencyReserve(ctx.data),
    targetPriceCents: price,
    assumptions: ctx.assumptions,
  });
}

const docsStep: StepDef = {
  key: "docs",
  agent: "documents",
  kind: "analyse",
  capability: "read_passport",
  run: (ctx): StepOutcome => {
    const required = requiredDocuments(stringField(ctx.data.passport, "employment.status"));
    const missing = required.filter((d) => !ctx.data.documentTypes.includes(d));
    return {
      output: asJson({ required, missing }),
      evidence: required.map((docType) => ({ kind: "document", docType, present: ctx.data.documentTypes.includes(docType) })),
    };
  },
};

export const homeAffordability: MissionDef = {
  kind: "home_affordability",
  steps: [
    {
      key: "route",
      agent: "coordinator",
      kind: "message",
      capability: null,
      run: (ctx): StepOutcome => ({ output: asJson({ to: "mortgage", priceCents: targetPrice(ctx) }) }),
    },
    gatherStep,
    {
      key: "cash",
      agent: "mortgage",
      kind: "compute",
      capability: "read_passport",
      run: (ctx): StepOutcome => {
        const price = targetPrice(ctx);
        if (!price) return { output: { status: "needs_price" }, stop: true };
        const cash = purchaseCash(price, ctx.assumptions);
        const gap = Math.max(0, cash.cashNeededCents - num(ctx.outputs.gather, "availableCents"));
        return {
          output: asJson({ ...cash, cashGapCents: gap }),
          evidence: [{ kind: "calculator", name: "purchaseCash" }, ...cashEvidence(ctx, cash)],
        };
      },
    },
    {
      key: "payment",
      agent: "mortgage",
      kind: "compute",
      capability: "read_passport",
      run: (ctx): StepOutcome => {
        const r = assessPurchase({ ...baseInput(ctx), priceCents: num(ctx.outputs.cash, "priceCents") });
        return {
          output: asJson({
            monthlyPaymentCents: r.monthlyPaymentCents,
            debtToIncome: r.debtToIncome,
            stressRate: r.stress.annualRate,
            stressPaymentCents: r.stress.monthlyPaymentCents,
            stressDebtToIncome: r.stress.debtToIncome,
            annualRate: r.annualRate,
            termYears: r.termYears,
            totalInterestCents: r.totalInterestCents,
            totalCostCents: r.totalCostCents,
          }),
          evidence: [
            { kind: "calculator", name: "assessPurchase" },
            ...assumptionEvidence(ctx, ["fixedRate", "maxPaymentToIncome", "stretchPaymentToIncome", "stressRateDelta"]),
          ],
        };
      },
    },
    {
      key: "verdict",
      agent: "mortgage",
      kind: "analyse",
      capability: "read_passport",
      run: (ctx): StepOutcome => {
        const r = assessPurchase({ ...baseInput(ctx), priceCents: num(ctx.outputs.cash, "priceCents") });
        const a = affordability(baseInput(ctx));
        return {
          output: asJson({ verdict: r.verdict, reasons: r.reasons, maxPriceCents: a.maxPriceCents, limitedBy: a.limitedBy }),
          evidence: [{ kind: "calculator", name: "affordability" }],
        };
      },
    },
  ],
  summarize: (ctx) => {
    const nd = needsData(ctx);
    if (nd) return nd;
    if (str(ctx.outputs.cash, "status") === "needs_price") return { status: "needs_price" };
    return asJson({
      status: "ok",
      priceCents: num(ctx.outputs.cash, "priceCents"),
      depositCents: num(ctx.outputs.cash, "depositCents"),
      costsCents: num(ctx.outputs.cash, "costsCents"),
      taxCents: optNum(ctx.outputs.cash, "taxCents"),
      otherCostsCents: optNum(ctx.outputs.cash, "otherCostsCents"),
      region: ctx.assumptions.region,
      cashNeededCents: num(ctx.outputs.cash, "cashNeededCents"),
      cashGapCents: num(ctx.outputs.cash, "cashGapCents"),
      availableSavingsCents: num(ctx.outputs.gather, "availableCents"),
      reserveCents: num(ctx.outputs.gather, "reserveCents"),
      ...ctx.outputs.payment,
      ...ctx.outputs.verdict,
    });
  },
};

export const depositNeeded: MissionDef = {
  kind: "deposit_needed",
  steps: [
    gatherStep,
    {
      key: "cash",
      agent: "mortgage",
      kind: "compute",
      capability: "read_passport",
      run: (ctx): StepOutcome => {
        const price = targetPrice(ctx);
        if (!price) return { output: { status: "needs_price" }, stop: true };
        const cash = purchaseCash(price, ctx.assumptions);
        const available = num(ctx.outputs.gather, "availableCents");
        const gap = Math.max(0, cash.cashNeededCents - available);
        const surplus = num(ctx.outputs.gather, "surplusCents");
        return {
          output: asJson({
            ...cash,
            region: ctx.assumptions.region,
            availableSavingsCents: available,
            cashGapCents: gap,
            monthsToClose: gap === 0 ? 0 : surplus > 0 ? Math.ceil(gap / surplus) : null,
          }),
          evidence: [{ kind: "calculator", name: "purchaseCash" }, ...cashEvidence(ctx, cash)],
        };
      },
    },
  ],
  summarize: (ctx) => {
    const nd = needsData(ctx);
    if (nd) return nd;
    if (str(ctx.outputs.cash, "status") === "needs_price") return { status: "needs_price" };
    return { status: "ok", ...ctx.outputs.cash };
  },
};

export const mortgageReadinessMission: MissionDef = {
  kind: "mortgage_readiness",
  steps: [
    gatherStep,
    docsStep,
    {
      key: "readiness",
      agent: "mortgage",
      kind: "analyse",
      capability: "read_passport",
      run: (ctx): StepOutcome => {
        const r = readinessFor(ctx, targetPrice(ctx));
        return {
          output: asJson({
            score: r.score,
            verdict: r.verdict,
            gaps: r.gaps,
            targetPriceCents: r.targetPriceCents,
            maxPriceCents: r.affordability?.maxPriceCents ?? null,
          }),
          evidence: [{ kind: "calculator", name: "mortgageReadiness" }],
        };
      },
    },
  ],
  summarize: (ctx) => {
    const nd = needsData(ctx);
    if (nd) return nd;
    return { status: "ok", ...ctx.outputs.readiness, missingDocs: arr(ctx.outputs.docs, "missing") };
  },
};

function buildPlan(ctx: StepContext): JsonObject {
  return asJson(
    ninetyDayPlan(readinessFor(ctx, targetPrice(ctx)), {
      cutsMonthlyCents: ctx.data.approvedCutsMonthlyCents,
      potentialCutsMonthlyCents: num(ctx.outputs.capacity, "potentialCutsMonthlyCents"),
    }),
  );
}

export const mortgageReady90: MissionDef = {
  kind: "mortgage_ready_90",
  steps: [
    {
      key: "kickoff",
      agent: "coordinator",
      kind: "message",
      capability: null,
      run: (ctx): StepOutcome => ({ output: asJson({ team: ["passport", "documents", "mortgage", "savings"], priceCents: targetPrice(ctx) }) }),
    },
    gatherStep,
    docsStep,
    {
      key: "assess",
      agent: "mortgage",
      kind: "compute",
      capability: "read_passport",
      run: (ctx): StepOutcome => {
        const r = readinessFor(ctx, targetPrice(ctx));
        return {
          output: asJson({
            score: r.score,
            verdict: r.verdict,
            gaps: r.gaps,
            targetPriceCents: r.targetPriceCents,
            maxPriceCents: r.affordability?.maxPriceCents ?? null,
            cashGapCents: r.assessment?.cashGapCents ?? 0,
            debtToIncome: r.assessment?.debtToIncome ?? null,
            stressDebtToIncome: r.assessment?.stress.debtToIncome ?? null,
            monthlyPaymentCents: r.assessment?.monthlyPaymentCents ?? null,
          }),
          evidence: [{ kind: "calculator", name: "mortgageReadiness" }, ...cashEvidence(ctx, r.assessment), ...assumptionEvidence(ctx, ["fixedRate"])],
        };
      },
    },
    {
      key: "capacity",
      agent: "savings",
      kind: "analyse",
      capability: "read_passport",
      run: (ctx): StepOutcome => {
        const surplus = num(ctx.outputs.gather, "surplusCents");
        const gap = num(ctx.outputs.assess, "cashGapCents");
        const neededMonthly = gap > 0 ? Math.ceil(gap / 3 / 1000) * 1000 : 0;
        const shortfall = Math.max(0, neededMonthly - Math.max(0, surplus) - ctx.data.approvedCutsMonthlyCents);
        const cuts = findSpendingCuts(ctx.data.recurringCosts, {
          targetMonthlyCents: shortfall,
          discretionaryMonthlyCents: num(ctx.outputs.gather, "discretionaryCents"),
          alreadyCapped: ctx.data.spendingCapped,
        });
        return {
          output: asJson({
            surplusCents: surplus,
            neededMonthlyCents: neededMonthly,
            approvedCutsMonthlyCents: ctx.data.approvedCutsMonthlyCents,
            potentialCutsMonthlyCents: shortfall > 0 ? cuts.totalMonthlyCents : 0,
          }),
          evidence: [{ kind: "calculator", name: "monthlySurplus" }, { kind: "calculator", name: "findSpendingCuts" }],
        };
      },
    },
    {
      key: "plan",
      agent: "mortgage",
      kind: "plan",
      capability: "read_passport",
      run: (ctx): StepOutcome => {
        return { output: buildPlan(ctx), evidence: [{ kind: "calculator", name: "ninetyDayPlan" }] };
      },
    },
    {
      key: "activate",
      agent: "mortgage",
      kind: "approval",
      capability: "propose_actions",
      run: (ctx): StepOutcome => ({
        output: {},
        approval: {
          action: "activate_plan",
          payload: asJson({
            weeks: arr(ctx.outputs.plan, "weeks").length,
            monthlySavingNeededCents: num(ctx.outputs.plan, "monthlySavingNeededCents"),
            targetPriceCents: optNum(ctx.outputs.assess, "targetPriceCents"),
          }),
        },
      }),
    },
    {
      key: "tasks",
      agent: "coordinator",
      kind: "message",
      capability: null,
      run: (ctx): StepOutcome => {
        if (str(ctx.outputs.activate, "decision") !== "approved") return { output: { activated: false } };
        // Everyone's tasks, the user's included: the plan view follows them all (D39).
        // A plan prepared before 2026-12-22 could ask for more than the user earns: work it out again.
        const rebuilt = "monthlyTransferCents" in (ctx.outputs.plan ?? {}) ? null : buildPlan(ctx);
        const plan = rebuilt ?? ctx.outputs.plan;
        const tasks = arr(plan, "weeks").flatMap((w) => {
          const week = w as JsonObject;
          return arr(week, "tasks")
            .map((t) => t as JsonObject)
            .map((t) => ({
              agent: (str(t, "agent") ?? "coordinator") as AgentId,
              titleKey: `plan.${str(t, "key")}`,
              params: { ...((t.params as JsonObject | undefined) ?? {}), week: num(week, "week"), owner: str(t, "owner") === "you" ? "you" : "agent" },
            }));
        }).map((t, order) => ({ ...t, params: { ...t.params, order } }));
        return {
          output: {
            activated: true,
            tasks: tasks.length,
            ...(rebuilt && { plan: rebuilt }),
            startedOn: todayMadrid(ctx.now),
            // What later savings checks compare against.
            startingSavingsCents: num(ctx.outputs.gather, "liquidCents"),
          },
          effects: [{ type: "create_tasks", tasks }],
        };
      },
    },
  ],
  summarize: (ctx) => {
    const nd = needsData(ctx);
    if (nd) return nd;
    return asJson({
      status: "ok",
      ...ctx.outputs.assess,
      ...ctx.outputs.capacity,
      plan: ctx.outputs.tasks?.plan ?? ctx.outputs.plan ?? null,
      activated: ctx.outputs.tasks?.activated === true,
      startedOn: str(ctx.outputs.tasks, "startedOn"),
      startingSavingsCents: optNum(ctx.outputs.tasks, "startingSavingsCents"),
      missingDocs: arr(ctx.outputs.docs, "missing"),
    });
  },
};
