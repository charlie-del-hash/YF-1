import { AlertTriangle, CheckCircle2, CircleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { arr, num, optNum, str } from "@/lib/agents/missions/shared";
import type { JsonObject, MissionKind } from "@/lib/agents/types";
import { fmt, lookup, type Messages } from "@/lib/i18n";
import { formatEUR, formatPercent } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/types";
import { outOfReachText, planTaskText } from "@/lib/plan/text";

export function PlanWeeks({ plan, m, locale }: { plan: JsonObject; m: Messages; locale: Locale }) {
  return (
    <ol className="space-y-3" data-testid="plan-weeks">
      {arr(plan, "weeks").map((w) => {
        const week = w as JsonObject;
        return (
          <li key={num(week, "week")} className="rounded-lg border p-3">
            <p className="mb-1 text-sm font-semibold">{fmt(m.plan.week, { n: num(week, "week") })}</p>
            <ul className="space-y-1">
              {arr(week, "tasks").map((t, i) => {
                const task = t as JsonObject;
                return (
                  <li key={i} className="flex items-start gap-2 text-sm">
                    <Badge variant={str(task, "owner") === "you" ? "outline" : "secondary"} className="mt-0.5">
                      {str(task, "owner") === "you" ? m.plan.owner_you : str(task, "agent") ? lookup(m, `agents.${str(task, "agent")}.name`) : m.plan.owner_agent}
                    </Badge>
                    <span>{planTaskText(str(task, "key") ?? "", (task.params as JsonObject | undefined) ?? {}, m, locale)}</span>
                  </li>
                );
              })}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

function Verdict({ verdict, m }: { verdict: string | null; m: Messages }) {
  if (verdict === "ready")
    return (
      <Badge variant="success" className="text-sm">
        <CheckCircle2 /> {m.mortgage.verdictReady}
      </Badge>
    );
  if (verdict === "stretch")
    return (
      <Badge variant="warning" className="text-sm">
        <AlertTriangle /> {m.mortgage.verdictStretch}
      </Badge>
    );
  return (
    <Badge variant="destructive" className="text-sm">
      <CircleAlert /> {m.mortgage.verdictNotYet}
    </Badge>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted/60 p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** The structured verdict card for a finished mission. Every number is from the mission's stored result. */
export function MissionResult({ kind, result, m, locale, brief = false }: { kind: MissionKind; result: JsonObject | null; m: Messages; locale: Locale; /** Leaves out the week-by-week plan. */ brief?: boolean }) {
  if (!result) return null;
  const eur = (c: number) => formatEUR(c, locale);
  const status = str(result, "status");
  if (status === "needs_data") return <p className="text-sm">{fmt(m.agentChat.needsData, { count: arr(result, "missing").length })}</p>;
  if (status === "needs_price") return <p className="text-sm">{m.agentChat.needsPrice}</p>;

  switch (kind) {
    case "home_affordability":
      return (
        <div className="space-y-3" data-testid="affordability-result">
          <div className="flex flex-wrap items-center gap-2">
            <Verdict verdict={str(result, "verdict")} m={m} />
            <span className="text-sm text-muted-foreground">{eur(num(result, "priceCents"))}</span>
          </div>
          <ul className="list-disc space-y-0.5 pl-5 text-sm">
            {arr(result, "reasons").map((r) => (
              <li key={String(r)}>{lookup(m, `mortgage.reason_${String(r)}`)}</li>
            ))}
          </ul>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label={m.mortgage.cashNeeded} value={eur(num(result, "cashNeededCents"))} />
            {num(result, "cashGapCents") > 0 && <Stat label={m.mortgage.gap} value={eur(num(result, "cashGapCents"))} />}
            <Stat label={m.mortgage.monthlyPayment} value={eur(num(result, "monthlyPaymentCents"))} />
            <Stat label={m.mortgage.dti} value={formatPercent(num(result, "debtToIncome"), locale)} />
          </dl>
          <p className="text-xs text-muted-foreground">{m.common.notAdvice}</p>
        </div>
      );
    case "deposit_needed":
      return (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label={fmt(m.mortgage.deposit, { pct: "20 %" })} value={eur(num(result, "depositCents"))} />
          {optNum(result, "taxCents") === null ? (
            <Stat label={m.mortgage.purchaseCosts} value={eur(num(result, "costsCents"))} />
          ) : (
            <>
              <Stat label={m.mortgage.tax} value={eur(num(result, "taxCents"))} />
              <Stat label={m.mortgage.otherCosts} value={eur(num(result, "otherCostsCents"))} />
            </>
          )}
          <Stat label={m.mortgage.cashNeeded} value={eur(num(result, "cashNeededCents"))} />
          {num(result, "cashGapCents") > 0 && <Stat label={m.mortgage.gap} value={eur(num(result, "cashGapCents"))} />}
        </dl>
      );
    case "mortgage_readiness":
    case "mortgage_ready_90": {
      const plan = (result.plan as JsonObject | null) ?? null;
      const short = plan && outOfReachText(plan, m);
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Verdict verdict={str(result, "verdict")} m={m} />
            <span className="text-sm font-medium">{fmt(m.mortgage.readiness, { score: num(result, "score") })}</span>
          </div>
          <ul className="flex flex-wrap gap-1.5">
            {arr(result, "gaps").map((g, i) => {
              const gap = g as JsonObject;
              return (
                <li key={i}>
                  <Badge variant={str(gap, "severity") === "blocker" ? "destructive" : "warning"}>
                    {lookup(m, `gapKinds.${str(gap, "kind")}`)}
                    {optNum(gap, "amountCents") ? ` · ${eur(num(gap, "amountCents"))}` : ""}
                    {optNum(gap, "months") ? ` · ${num(gap, "months") === 1 ? m.missionUi.monthsLeftOne : fmt(m.missionUi.monthsLeft, { months: num(gap, "months") })}` : ""}
                  </Badge>
                </li>
              );
            })}
          </ul>
          {short && <p className="text-sm">{short.text}</p>}
          {plan && !brief && <PlanWeeks plan={plan} m={m} locale={locale} />}
        </div>
      );
    }
    case "cut_spending":
      return (
        <div className="space-y-2">
          {(result.declined === true || result.outdated === true) && (
            <p className="text-sm text-muted-foreground">{result.outdated === true ? m.stepSummaries.noNewTodos : m.stepSummaries.notApplied}.</p>
          )}
          <p className="text-sm font-medium">{fmt(m.stepSummaries.cuts, { count: arr(result, "actions").length, total: eur(num(result, "totalMonthlyCents")) })}</p>
          <ul className="space-y-1 text-sm">
            {arr(result, "actions").map((a, i) => {
              const act = a as JsonObject;
              return (
                <li key={i} className="flex justify-between gap-3">
                  <span>{fmt(lookup(m, `cuts.${str(act, "kind")}`), { name: str(act, "costName") ?? "" })}</span>
                  <span className="shrink-0 font-medium tabular-nums">
                    {eur(num(act, "monthlySavingCents"))}
                    {m.common.perMonth}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      );
    case "emergency_fund":
      return (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label={m.savings.target} value={eur(num(result, "targetCents"))} />
          <Stat label={m.savings.saved} value={eur(num(result, "savedCents"))} />
          <Stat label={m.savings.monthly} value={eur(num(result, "monthlyCents"))} />
          <Stat label={m.savings.monthsLeft} value={optNum(result, "monthsToGoal") === null ? "—" : String(num(result, "monthsToGoal"))} />
        </dl>
      );
    case "document_collection":
      return (
        <ul className="list-disc pl-5 text-sm">
          {arr(result, "missing").map((d) => (
            <li key={String(d)}>{lookup(m, `docTypes.${String(d)}`)}</li>
          ))}
        </ul>
      );
    case "share_passport":
      return <p className="text-sm">{result.approved === true ? m.agentChat.shareSimulated : m.agentChat.shareDeclined}</p>;
  }
}
