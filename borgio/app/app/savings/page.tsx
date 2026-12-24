import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, FileSearch } from "lucide-react";
import { MissionResult } from "@/components/missions/mission-result";
import { StartMissionButton } from "@/components/missions/start-mission-button";
import { PageContainer, PageHeader } from "@/components/page-header";
import { FieldEditor } from "@/components/passport/field-editor";
import { AddCostDialog, AddGoalDialog, AddToGoalForm, ConfirmCancelledButton, ConfirmChangedDialog, DeleteCostButton, QuickAddCosts } from "@/components/savings/savings-forms";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { listMissions, listTodos } from "@/features/missions/queries";
import { getGoals, getPassport } from "@/features/passport/queries";
import { getRecurringCosts } from "@/features/savings/queries";
import { isAboutBill } from "@/features/savings/todos";
import { requireOnboardedViewer } from "@/lib/auth";
import { monthlyAmount, monthsToGoal } from "@/lib/calculators/savings";
import { fmt, lookup } from "@/lib/i18n";
import { formatEUR } from "@/lib/i18n/format";
import { formatFieldValue, missionNote } from "@/lib/missions/present";
import { getI18n } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.savings.title };
}

/** Bills shown before the rest are folded away. The ones waiting for the user are always shown. */
const SHOWN = 5;
const VARIABLE = "expenses.discretionary_monthly";

export default async function SavingsPage() {
  const viewer = await requireOnboardedViewer("/app/savings");
  const [{ m, locale }, costs, goals, missions, todos, passport] = await Promise.all([
    getI18n(),
    getRecurringCosts(),
    getGoals(),
    listMissions({ kinds: ["cut_spending", "emergency_fund"], limit: 20 }),
    listTodos(),
    getPassport(viewer.id),
  ]);
  const t = m.savings;
  /** Bills to renegotiate or switch, rather than cancel. */
  const changes = todos.filter((x) => x.status !== "done" && ["cuts.switch_gym", "cuts.renegotiate_telecom"].includes(x.titleKey));
  const toChange = (bill: { id: string; name: string }) => changes.some((x) => isAboutBill(x.params, bill));
  const eur = (c: number) => formatEUR(c, locale);
  const active = costs.filter((c) => c.status !== "cancelled");
  const total = active.reduce((s, c) => s + monthlyAmount(c), 0);
  const nonEssential = active.filter((c) => !c.essential).reduce((s, c) => s + monthlyAmount(c), 0);
  const variable = passport[VARIABLE];

  // What needs the user first, then what could be cut, dearest first. Cancelled ones last.
  const rank = (c: (typeof costs)[number]) => (c.status === "to_cancel" ? 0 : c.status === "cancelled" ? 3 : c.essential ? 2 : 1);
  const sorted = [...costs].sort((a, b) => rank(a) - rank(b) || monthlyAmount(b) - monthlyAmount(a));
  const pending = sorted.filter((c) => c.status === "to_cancel").length;
  // Folding one or two rows away would take as much room as showing them.
  const shown = costs.length - Math.max(SHOWN, pending) <= 2 ? costs.length : Math.max(SHOWN, pending);
  /** Still building the list: keep offering the usual bills. */
  const few = costs.length < SHOWN;

  const costRow = (c: (typeof costs)[number]) => (
    <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5" data-cost={c.name} data-status={c.status}>
      <div className="min-w-0 flex-1">
        <p className={c.status === "cancelled" ? "font-medium text-muted-foreground line-through" : "font-medium"}>{c.name}</p>
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>{lookup(m, `costCategories.${c.category}`)}</span>
          {c.essential && <Badge variant="outline">{t.essential}</Badge>}
          {c.status === "to_cancel" && <Badge variant="warning">{toChange(c) ? t.toChange : t.toCancel}</Badge>}
          {c.status === "cancelled" && <Badge variant="success">{t.cancelled}</Badge>}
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
  );

  /** What the Savings agent can do with this data: start it, follow it, or read what it found. */
  const mission = (kind: "cut_spending" | "emergency_fund") => {
    const cut = kind === "cut_spending";
    const latest = missions.find((x) => x.kind === kind);
    const open = missions.find((x) => x.kind === kind && ["running", "waiting_approval", "blocked"].includes(x.status));
    const done = missions.find((x) => x.kind === kind && x.status === "completed");
    const note = open ? missionNote(open.status, viewer.agentsPaused, m) : latest ? missionNote(latest.status, viewer.agentsPaused, m) : null;
    return (
      <div className="space-y-3 rounded-lg border border-primary/30 bg-accent/40 p-3" data-testid={`ask-${kind}`}>
        <div className="space-y-2 sm:flex sm:items-center sm:justify-between sm:gap-4 sm:space-y-0">
          <div>
            <p className="font-medium">{cut ? t.cutsTitle : t.emergencyTitle}</p>
            <p className="text-sm text-muted-foreground">{note ?? (cut ? t.cutsBody : t.emergencyBody)}</p>
          </div>
          {open ? (
            <Button asChild size="sm" className="shrink-0">
              <Link href={`/app/missions/${open.id}`}>{open.status === "waiting_approval" ? m.missionUi.seeProposal : t.seeMission}</Link>
            </Button>
          ) : (
            <StartMissionButton
              kind={kind}
              inputs={cut ? { targetMonthlyCents: 20_000 } : { targetCents: 1_000_000 }}
              label={cut ? t.cutsStart : t.emergencyStart}
              variant={cut && !done ? "default" : "outline"}
              size="sm"
              goTo
            />
          )}
        </div>
        {done && !open && (
          // Approved cuts are already on the bills below, so their list starts folded.
          <details className="group border-t border-primary/15 pt-1" open={!cut} data-testid={`last-${kind}`}>
            <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
              <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
              {t.lastResult}
            </summary>
            <div className="space-y-2 pt-1">
              <MissionResult kind={kind} result={done.result} m={m} locale={locale} />
              <Link href={`/app/missions/${done.id}`} className="inline-block text-xs font-medium text-primary underline-offset-4 hover:underline">
                {m.missionUi.viewMission}
              </Link>
            </div>
          </details>
        )}
      </div>
    );
  };

  return (
    <PageContainer>
      <PageHeader title={t.title} description={t.subtitle} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-2">
            <div>
              <CardTitle>{t.recurringTitle}</CardTitle>
              {costs.length > 0 && <CardDescription>{fmt(t.recurringTotal, { total: eur(total), nonEssential: eur(nonEssential) })}</CardDescription>}
            </div>
            {costs.length > 0 && <AddCostDialog />}
          </CardHeader>
          <CardContent className="space-y-3">
            {(costs.length > 0 || Number(variable?.value ?? 0) > 0 || missions.some((x) => x.kind === "cut_spending")) && mission("cut_spending")}
            {costs.length > 0 && (
              <div data-testid="recurring-costs">
                <ul className="divide-y">{sorted.slice(0, shown).map(costRow)}</ul>
                {sorted.length > shown && (
                  <details className="group border-t" data-testid="more-costs">
                    <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
                      <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
                      {fmt(t.recurringMore, { count: sorted.length - shown })}
                    </summary>
                    <ul className="divide-y">{sorted.slice(shown).map(costRow)}</ul>
                  </details>
                )}
              </div>
            )}
            <div className={cn("flex flex-wrap items-center justify-between gap-x-3 gap-y-2", costs.length === 0 ? "rounded-lg border border-primary/30 bg-accent/40 p-3" : "border-t pt-3")}>
              <p className={costs.length === 0 ? "font-medium" : "text-sm text-muted-foreground"}>{costs.length === 0 ? t.importFirst : t.importMore}</p>
              <Button asChild size="sm" variant={costs.length === 0 ? "default" : "outline"}>
                <Link href="/app/savings/import" data-testid="import-statement">
                  <FileSearch />
                  {t.importCta}
                </Link>
              </Button>
            </div>
            {few && (
              <>
                <p className="text-sm">{costs.length === 0 ? t.recurringEmpty : t.recurringAnyElse}</p>
                <QuickAddCosts have={costs.map((c) => c.category)} withOther={costs.length === 0} />
              </>
            )}
            {(costs.length === 0 || (few && !variable)) && (
              <div className="border-t pt-3">
                <p className="text-sm text-muted-foreground">{costs.length === 0 ? t.recurringNone : t.variableAsk}</p>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <p className="text-sm font-medium">
                    {lookup(m, `fields.${VARIABLE}`)}
                    {variable && <span className="tabular-nums">: {formatFieldValue(VARIABLE, variable.value, m, locale)}</span>}
                  </p>
                  <FieldEditor field={VARIABLE} current={variable?.value} display={variable ? formatFieldValue(VARIABLE, variable.value, m, locale) : ""} />
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader className="flex-row items-start justify-between gap-2">
            <CardTitle>{t.goalsTitle}</CardTitle>
            <AddGoalDialog />
          </CardHeader>
          <CardContent className="space-y-5">
            {goals.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t.goalsEmpty}</p>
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
                        {fmt(t.goalProgress, { saved: eur(g.savedCents), target: eur(g.targetCents) })} ·{" "}
                        {g.monthlyContributionCents > 0
                          ? `${eur(g.monthlyContributionCents)}${m.common.perMonth} · ${Number.isFinite(months) ? fmt(t.goalEta, { months }) : ""}`
                          : t.goalNoEta}
                      </p>
                      <AddToGoalForm id={g.id} name={g.name} />
                    </li>
                  );
                })}
              </ul>
            )}
            {mission("emergency_fund")}
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
