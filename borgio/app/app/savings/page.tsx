import type { Metadata } from "next";
import Link from "next/link";
import { MissionResult } from "@/components/missions/mission-result";
import { StartMissionButton } from "@/components/missions/start-mission-button";
import { PageContainer, PageHeader } from "@/components/page-header";
import { AddCostDialog, AddGoalDialog, AddToGoalForm, ConfirmCancelledButton, ConfirmChangedDialog, DeleteCostButton } from "@/components/savings/savings-forms";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { listMissions, listTodos } from "@/features/missions/queries";
import { getGoals } from "@/features/passport/queries";
import { getRecurringCosts } from "@/features/savings/queries";
import { isAboutBill } from "@/features/savings/todos";
import { requireOnboardedViewer } from "@/lib/auth";
import { monthlyAmount, monthsToGoal } from "@/lib/calculators/savings";
import { fmt, lookup } from "@/lib/i18n";
import { formatEUR } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.savings.title };
}

export default async function SavingsPage() {
  await requireOnboardedViewer("/app/savings");
  const [{ m, locale }, costs, goals, missions, todos] = await Promise.all([
    getI18n(),
    getRecurringCosts(),
    getGoals(),
    listMissions({ kinds: ["cut_spending", "emergency_fund"], limit: 4 }),
    listTodos(),
  ]);
  /** Bills to renegotiate or switch, rather than cancel. */
  const changes = todos.filter((t) => t.status !== "done" && ["cuts.switch_gym", "cuts.renegotiate_telecom"].includes(t.titleKey));
  const toChange = (bill: { id: string; name: string }) => changes.some((t) => isAboutBill(t.params, bill));
  const eur = (c: number) => formatEUR(c, locale);
  const active = costs.filter((c) => c.status !== "cancelled");
  const total = active.reduce((s, c) => s + monthlyAmount(c), 0);
  const nonEssential = active.filter((c) => !c.essential).reduce((s, c) => s + monthlyAmount(c), 0);
  const latest = (kind: string) => missions.find((x) => x.kind === kind && x.status === "completed");

  return (
    <PageContainer>
      <PageHeader title={m.savings.title} description={m.savings.subtitle} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader className="gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle>{m.savings.recurringTitle}</CardTitle>
              <CardDescription>{fmt(m.savings.recurringTotal, { total: eur(total), nonEssential: eur(nonEssential) })}</CardDescription>
            </div>
            <AddCostDialog />
          </CardHeader>
          <CardContent>
            {costs.length === 0 ? (
              <p className="text-sm text-muted-foreground">{m.savings.recurringEmpty}</p>
            ) : (
              <ul className="divide-y" data-testid="recurring-costs">
                {costs.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5" data-cost={c.name} data-status={c.status}>
                    <div className="min-w-0 flex-1">
                      <p className={c.status === "cancelled" ? "font-medium text-muted-foreground line-through" : "font-medium"}>{c.name}</p>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span>{lookup(m, `costCategories.${c.category}`)}</span>
                        {c.essential && <Badge variant="outline">{m.savings.essential}</Badge>}
                        {c.status === "to_cancel" && <Badge variant="warning">{toChange(c) ? m.savings.toChange : m.savings.toCancel}</Badge>}
                        {c.status === "cancelled" && <Badge variant="success">{m.savings.cancelled}</Badge>}
                      </div>
                    </div>
                    <p className="text-right font-semibold tabular-nums">
                      {eur(c.amountCents)}
                      <span className="text-xs font-normal text-muted-foreground">{c.frequency === "yearly" ? m.common.perYear : m.common.perMonth}</span>
                    </p>
                    <div className={cn("flex items-center gap-1", c.status === "to_cancel" && "w-full justify-between sm:w-auto")}>
                      {c.status === "to_cancel" &&
                        (toChange(c) ? (
                          <ConfirmChangedDialog id={c.id} name={c.name} currentCents={c.amountCents} perYear={c.frequency === "yearly"} />
                        ) : (
                          <ConfirmCancelledButton id={c.id} />
                        ))}
                      <DeleteCostButton id={c.id} name={c.name} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-2">
              <CardTitle>{m.savings.goalsTitle}</CardTitle>
              <AddGoalDialog />
            </CardHeader>
            <CardContent>
              {goals.length === 0 ? (
                <p className="text-sm text-muted-foreground">{m.savings.goalsEmpty}</p>
              ) : (
                <ul className="space-y-5" data-testid="goals">
                  {goals.map((g) => {
                    const pct = Math.min(100, Math.round((g.savedCents / g.targetCents) * 100));
                    const months = monthsToGoal(g.targetCents - g.savedCents, g.monthlyContributionCents);
                    return (
                      <li key={g.id} className="space-y-1.5" data-goal={g.kind}>
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="font-medium">{g.name}</p>
                          <p className="text-sm tabular-nums">{pct}%</p>
                        </div>
                        <Progress value={pct} aria-label={g.name} />
                        <p className="text-xs text-muted-foreground">
                          {fmt(m.savings.goalProgress, { saved: eur(g.savedCents), target: eur(g.targetCents) })} ·{" "}
                          {g.monthlyContributionCents > 0
                            ? `${eur(g.monthlyContributionCents)}${m.common.perMonth} · ${Number.isFinite(months) ? fmt(m.savings.goalEta, { months }) : ""}`
                            : m.savings.goalNoEta}
                        </p>
                        <AddToGoalForm id={g.id} name={g.name} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{m.savings.missionsTitle}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {(["cut_spending", "emergency_fund"] as const).map((kind) => {
                const done = latest(kind);
                return (
                  <div key={kind} className="space-y-2 rounded-lg border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">{kind === "cut_spending" ? m.missionControl.startCut : m.missionControl.startEmergency}</p>
                      <StartMissionButton
                        kind={kind}
                        inputs={kind === "cut_spending" ? { targetMonthlyCents: 20000 } : { targetCents: 1_000_000 }}
                        label={m.missionUi.start}
                        size="sm"
                        goTo
                      />
                    </div>
                    {done && (
                      <>
                        <MissionResult kind={kind} result={done.result} m={m} locale={locale} />
                        <Link href={`/app/missions/${done.id}`} className="text-xs font-medium text-primary underline-offset-4 hover:underline">
                          {m.missionUi.viewMission}
                        </Link>
                      </>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}
