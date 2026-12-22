/**
 * Savings, documents and sharing missions. Nothing here moves money or
 * contacts anyone: approved actions become to-dos and goals the user owns.
 */
import { emergencyFundPlan, findSpendingCuts, monthlyAmount, monthsToGoal } from "../../calculators/savings";
import { completeness } from "../../passport/completeness";
import { numberField, stringField } from "../../passport/fields";
import { requiredDocuments } from "../../calculators/readiness";
import type { Effect, JsonObject, MissionDef, StepOutcome } from "../types";
import { arr, asJson, gatherFinancials, needsData, num, optNum, str } from "./shared";

export const cutSpending: MissionDef = {
  kind: "cut_spending",
  steps: [
    {
      key: "gather",
      agent: "passport",
      kind: "gather",
      capability: "read_passport",
      run: (ctx): StepOutcome => gatherFinancials(ctx, []),
    },
    {
      key: "scan",
      agent: "savings",
      kind: "analyse",
      capability: "read_passport",
      run: (ctx): StepOutcome => {
        const active = ctx.data.recurringCosts.filter((c) => c.status === "active");
        return {
          output: asJson({
            count: active.length,
            monthlyTotalCents: active.reduce((s, c) => s + monthlyAmount(c), 0),
          }),
          evidence: active.map((c) => ({ kind: "recurring_cost", name: c.name, amountCents: c.amountCents, frequency: c.frequency })),
        };
      },
    },
    {
      key: "cuts",
      agent: "savings",
      kind: "compute",
      capability: "read_passport",
      run: (ctx): StepOutcome => {
        const target = optNum(ctx.inputs, "targetMonthlyCents") ?? 20000;
        const r = findSpendingCuts(ctx.data.recurringCosts, {
          targetMonthlyCents: target,
          discretionaryMonthlyCents: num(ctx.outputs.gather, "discretionaryCents"),
          alreadyCapped: ctx.data.spendingCapped,
        });
        return {
          output: asJson({ targetMonthlyCents: target, actions: r.actions, totalMonthlyCents: r.totalMonthlyCents, reachedTarget: r.reachedTarget }),
          evidence: [{ kind: "calculator", name: "findSpendingCuts" }],
        };
      },
    },
    {
      key: "approve",
      agent: "savings",
      kind: "approval",
      capability: "propose_actions",
      run: (ctx): StepOutcome => {
        const actions = arr(ctx.outputs.cuts, "actions");
        if (actions.length === 0) return { output: { skipped: true } };
        return {
          output: {},
          approval: {
            action: "apply_spending_cuts",
            payload: asJson({ actions, totalMonthlyCents: num(ctx.outputs.cuts, "totalMonthlyCents") }),
          },
        };
      },
    },
    {
      key: "apply",
      agent: "savings",
      kind: "message",
      capability: null,
      run: (ctx): StepOutcome => {
        if (str(ctx.outputs.approve, "decision") !== "approved") return { output: { applied: false } };
        // The proposal may be old: keep what still makes sense with today's bills, for what it saves today,
        // and never for more than they said yes to.
        const today = findSpendingCuts(ctx.data.recurringCosts, {
          targetMonthlyCents: 0,
          discretionaryMonthlyCents: numberField(ctx.data.passport, "expenses.discretionary_monthly") ?? 0,
          alreadyCapped: ctx.data.spendingCapped,
        }).allCandidates;
        const actions = arr(ctx.outputs.cuts, "actions").flatMap((x) => {
          const approved = x as JsonObject;
          const now = today.find((c) => c.kind === str(approved, "kind") && (c.costId ?? null) === str(approved, "costId"));
          return now ? [{ ...now, monthlySavingCents: Math.min(now.monthlySavingCents, num(approved, "monthlySavingCents")) }] : [];
        });
        if (actions.length === 0) return { output: { applied: false, outdated: true } };
        const costIds = actions.map((a) => a.costId).filter((id): id is string => Boolean(id));
        const effects: Effect[] = [
          // First, so that if this step fails half-way and runs again, the bills still count as cuts to make.
          {
            type: "create_tasks",
            tasks: actions.map((a) => ({
              agent: "savings" as const,
              titleKey: `cuts.${a.kind}`,
              params: asJson({
                name: a.costName ?? "",
                amount: a.monthlySavingCents,
                // Kept here because the bill can be deleted later.
                essential: ctx.data.recurringCosts.find((c) => c.id === a.costId)?.essential ?? false,
                ...(a.costId && { costId: a.costId }),
              }),
            })),
          },
          { type: "recurring_costs_status", costIds, status: "to_cancel" },
        ];
        const totalMonthlyCents = actions.reduce((s, a) => s + a.monthlySavingCents, 0);
        const reachedTarget = totalMonthlyCents >= num(ctx.outputs.cuts, "targetMonthlyCents");
        return { output: asJson({ applied: true, todos: actions.length, actions, totalMonthlyCents, reachedTarget }), effects };
      },
    },
  ],
  summarize: (ctx) =>
    asJson({
      status: "ok",
      ...ctx.outputs.cuts,
      // What became to-dos, which can be less than what was proposed.
      ...(ctx.outputs.apply?.applied === true && { actions: arr(ctx.outputs.apply, "actions"), totalMonthlyCents: num(ctx.outputs.apply, "totalMonthlyCents"), reachedTarget: ctx.outputs.apply.reachedTarget === true }),
      applied: ctx.outputs.apply?.applied === true,
      declined: str(ctx.outputs.approve, "decision") === "rejected",
      outdated: ctx.outputs.apply?.outdated === true,
    }),
};

export const emergencyFund: MissionDef = {
  kind: "emergency_fund",
  steps: [
    {
      key: "gather",
      agent: "passport",
      kind: "gather",
      capability: "read_passport",
      run: (ctx): StepOutcome => gatherFinancials(ctx, ["employment.net_monthly_income", "expenses.essential_monthly"]),
    },
    {
      key: "plan",
      agent: "savings",
      kind: "compute",
      capability: "read_passport",
      run: (ctx): StepOutcome => {
        const target = optNum(ctx.inputs, "targetCents") ?? 1_000_000;
        const capacity = Math.max(0, num(ctx.outputs.gather, "surplusCents") + ctx.data.approvedCutsMonthlyCents);
        const saved = ctx.data.goals.find((g) => g.kind === "emergency_fund")?.savedCents ?? 0;
        const deposit = ctx.data.goals.find((g) => g.kind === "home_deposit");
        const depositRemaining = deposit ? Math.max(0, deposit.targetCents - deposit.savedCents) : 0;
        // The deposit goal goes first if there is one; the fund starts when it's done.
        const startsAfterMonths = depositRemaining > 0 ? monthsToGoal(depositRemaining, capacity) : 0;
        const plan = emergencyFundPlan({
          targetCents: target,
          savedCents: saved,
          monthlyCents: capacity,
          essentialMonthlyCents: num(ctx.outputs.gather, "essentialCents"),
        });
        return {
          output: asJson({
            ...plan,
            startsAfterMonths,
            totalMonths: Number.isFinite(startsAfterMonths) ? startsAfterMonths + plan.monthsToGoal : null,
          }),
          evidence: [{ kind: "calculator", name: "emergencyFundPlan" }, { kind: "calculator", name: "monthlySurplus" }],
        };
      },
    },
    {
      key: "commit",
      agent: "savings",
      kind: "approval",
      capability: "propose_actions",
      run: (ctx): StepOutcome => {
        // Nothing left to save, or nothing to save with: there's no plan to commit to.
        if (num(ctx.outputs.plan, "remainingCents") === 0 || num(ctx.outputs.plan, "monthlyCents") === 0) return { output: { skipped: true } };
        return {
          output: {},
          approval: {
            action: "commit_savings_plan",
            payload: asJson({ targetCents: num(ctx.outputs.plan, "targetCents"), monthlyCents: num(ctx.outputs.plan, "monthlyCents") }),
          },
        };
      },
    },
    {
      key: "goal",
      agent: "savings",
      kind: "message",
      capability: null,
      run: (ctx): StepOutcome => {
        if (str(ctx.outputs.commit, "decision") !== "approved") return { output: { committed: false } };
        const name = ctx.data.locale === "en" ? "Emergency fund" : "Fondo de emergencia";
        return {
          output: { committed: true },
          effects: [
            {
              type: "upsert_goal",
              kind: "emergency_fund",
              name,
              targetCents: num(ctx.outputs.plan, "targetCents"),
              monthlyContributionCents: num(ctx.outputs.plan, "monthlyCents"),
            },
          ],
        };
      },
    },
  ],
  summarize: (ctx) => {
    const nd = needsData(ctx);
    if (nd) return nd;
    return asJson({ status: "ok", ...ctx.outputs.plan, committed: ctx.outputs.goal?.committed === true });
  },
};

export const documentCollection: MissionDef = {
  kind: "document_collection",
  steps: [
    {
      key: "checklist",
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
    },
    {
      key: "request",
      agent: "documents",
      kind: "request",
      capability: "request_documents",
      run: (ctx): StepOutcome => ({ output: asJson({ requested: arr(ctx.outputs.checklist, "missing") }) }),
    },
  ],
  summarize: (ctx) => asJson({ status: "ok", ...ctx.outputs.checklist }),
};

export const sharePassport: MissionDef = {
  kind: "share_passport",
  steps: [
    {
      key: "prepare",
      agent: "passport",
      kind: "gather",
      capability: "read_passport",
      run: (ctx): StepOutcome => {
        const c = completeness(ctx.data.passport);
        return {
          output: asJson({ score: c.score, verifiedScore: c.verifiedScore, fields: c.filled, documents: ctx.data.documentTypes.length }),
          evidence: [{ kind: "calculator", name: "completeness" }],
        };
      },
    },
    {
      key: "consent",
      agent: "passport",
      kind: "approval",
      capability: "prepare_sharing",
      run: (ctx): StepOutcome => ({
        output: {},
        approval: {
          action: "share_passport_with_broker",
          payload: asJson({ recipient: "broker", fields: num(ctx.outputs.prepare, "fields"), simulated: true }),
        },
      }),
    },
    {
      key: "share",
      agent: "passport",
      kind: "message",
      capability: null,
      run: (ctx): StepOutcome => {
        if (str(ctx.outputs.consent, "decision") !== "approved") return { output: { shared: false, declined: true } };
        // v1 has no broker partner: the consent is recorded, nothing is sent.
        return {
          output: { shared: false, simulated: true },
          effects: [{ type: "audit", event: "passport.share_simulated", details: { recipient: "broker" } }],
        };
      },
    },
  ],
  summarize: (ctx) =>
    asJson({ status: "ok", ...ctx.outputs.prepare, ...ctx.outputs.share, approved: str(ctx.outputs.consent, "decision") === "approved" }),
};
