import { ChevronRight, Circle, CircleCheck } from "lucide-react";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { StartMissionButton } from "@/components/missions/start-mission-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { CurrentPlan } from "@/features/plan/queries";
import { fmt, lookup, type Messages } from "@/lib/i18n";
import { formatDate } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/types";
import { PLAN_WEEKS, planPercent, weekEnds, type PlanItem } from "@/lib/plan/state";
import { planTaskHref, planTaskText } from "@/lib/plan/text";
import { PlanTaskLink } from "./plan-task-link";
import { TaskToggle } from "./task-toggle";

/** The 90-day plan while it runs: what's yours to do now, then every week, folded (DECISIONS.md D39). */
export function PlanProgress({ plan, m, locale }: { plan: CurrentPlan; m: Messages; locale: Locale }) {
  const { view } = plan;
  const t = m.planView;
  return (
    <Card className="border-primary/30" data-testid="plan-progress" data-week={view.week} data-finished={view.finished}>
      <CardHeader>
        <CardTitle className="text-lg">{m.mortgage.planTitle}</CardTitle>
        <CardDescription>
          {view.finished ? t.finished : fmt(t.week, { n: view.week, total: PLAN_WEEKS, date: formatDate(weekEnds(view.startedOn, view.week), locale) })}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-1.5">
          <Progress value={planPercent(view)} aria-hidden />
          <p className="text-sm text-muted-foreground">{fmt(t.progress, { done: view.done, total: view.total })}</p>
        </div>

        <section aria-labelledby="plan-now" className="space-y-2">
          <h2 id="plan-now" className="font-semibold">{view.finished ? t.leftTitle : t.nowTitle}</h2>
          {view.now.length > 0 && (
            <ul className="divide-y" data-testid="plan-now">
              {view.now.map((i) => (
                <Item key={i.id} item={i} m={m} locale={locale} showLate />
              ))}
            </ul>
          )}
          {view.mine.length === 0 && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <CircleCheck aria-hidden className="size-5 shrink-0 text-success" />
              {view.finished ? t.allDone : t.nothingNow}
            </p>
          )}
        </section>

        {view.finished && <StartMissionButton kind="mortgage_ready_90" label={t.again} goTo />}

        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 py-1.5 text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
            {t.allWeeks}
          </summary>
          <ol className="mt-2 space-y-3" data-testid="plan-weeks">
            {view.weeks.map((w) => (
              <li key={w.week} className={w.state === "current" ? "rounded-lg border-2 border-primary/40 p-3" : "rounded-lg border p-3"}>
                <p className="mb-1 flex items-center gap-2 text-sm font-semibold">
                  {fmt(m.plan.week, { n: w.week })}
                  {w.state === "current" && <Badge>{t.current}</Badge>}
                </p>
                <ul className="divide-y">
                  {w.items.map((i) => (
                    <Item key={i.id} item={i} m={m} locale={locale} />
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </details>
      </CardContent>
    </Card>
  );
}

function Item({ item, m, locale, showLate = false }: { item: PlanItem; m: Messages; locale: Locale; showLate?: boolean }) {
  const text = planTaskText(item.key, item.params, m, locale);
  const done = item.state === "done";
  const href = item.owner === "you" && !done ? planTaskHref(item.key) : null;
  return (
    <li className="flex items-start gap-3 py-2.5 text-sm" data-plan-task={item.key} data-state={item.state}>
      {item.tickable ? (
        <TaskToggle id={item.id} done={done} label={text} />
      ) : item.owner === "you" ? (
        done ? <CircleCheck aria-label={m.planView.done} className="size-6 shrink-0 text-success" /> : <Circle aria-hidden className="size-6 shrink-0 text-muted-foreground/60" />
      ) : (
        <AgentAvatar agent={item.agent} size="sm" label={lookup(m, `agents.${item.agent}.name`)} />
      )}
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className={done ? "text-muted-foreground line-through" : ""}>{text}</p>
        {showLate && item.state === "late" && <p className="text-xs text-warning">{fmt(m.planView.late, { n: item.week })}</p>}
        {href && <PlanTaskLink href={href} label={lookup(m, `planView.go.${item.key}`)} m={m} className="inline-flex items-center gap-1 py-1 font-medium text-primary underline-offset-4 hover:underline" />}
      </div>
    </li>
  );
}
