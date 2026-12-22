import { ChevronRight, Circle, CircleCheck } from "lucide-react";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { StartMissionButton } from "@/components/missions/start-mission-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Explain } from "@/components/ui/explain";
import { Progress } from "@/components/ui/progress";
import type { CurrentPlan } from "@/features/plan/queries";
import { fmt, lookup, type Messages } from "@/lib/i18n";
import { formatDate } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/types";
import { PLAN_WEEKS, planPercent, weekEnds, type PlanItem } from "@/lib/plan/state";
import { agentResultText, type Need } from "@/lib/plan/agent-tasks";
import { NEED_HREF, planTaskHref, planTaskText } from "@/lib/plan/text";
import { cn } from "@/lib/utils";
import { PlanRunner } from "./plan-runner";
import { PlanTaskLink } from "./plan-task-link";
import { TaskSkip } from "./task-skip";
import { TaskToggle } from "./task-toggle";

/** The 90-day plan while it runs: what's yours to do now, then every week, folded (DECISIONS.md D39). */
export function PlanProgress({ plan, paused, m, locale }: { plan: CurrentPlan; paused: boolean; m: Messages; locale: Locale }) {
  const { view } = plan;
  const t = m.planView;
  return (
    <Card className="border-primary/30" data-testid="plan-progress" data-week={view.week} data-finished={view.finished}>
      <PlanRunner due={view.agentsDue} paused={paused} />
      <CardHeader>
        <h2 className="text-lg font-semibold leading-tight">{m.mortgage.planTitle}</h2>
        <CardDescription>
          {view.finished ? t.finished : fmt(t.week, { n: view.week, total: PLAN_WEEKS, date: formatDate(weekEnds(view.startedOn, view.week), locale) })}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {view.total > 0 && (
          <div className="space-y-1.5">
            <Progress value={planPercent(view)} aria-hidden />
            <p className="text-sm text-muted-foreground">{fmt(t.progress, { done: view.done, total: view.total })}</p>
          </div>
        )}

        <section aria-labelledby="plan-now" className="space-y-2">
          <h3 id="plan-now" className="font-semibold">{view.finished ? t.leftTitle : t.nowTitle}</h3>
          {view.now.length + view.waiting.length > 0 && (
            <ul className="divide-y" data-testid="plan-now">
              {view.now.map((i) => (
                <Item key={i.id} item={i} m={m} locale={locale} now />
              ))}
              {view.waiting.map((i) => (
                <WaitingItem key={i.id} item={i} m={m} locale={locale} />
              ))}
            </ul>
          )}
          {view.mine.length + view.waiting.length === 0 && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <CircleCheck aria-hidden className="size-5 shrink-0 text-success" />
              {view.finished ? t.allDone : t.nothingNow}
            </p>
          )}
        </section>

        {view.news.length > 0 && (
          <section aria-labelledby="plan-news" className="space-y-2">
            <h3 id="plan-news" className="font-semibold">{t.newsTitle}</h3>
            <ul className="space-y-3" data-testid="plan-news">
              {view.news.map((i) => (
                <li key={i.id} className="flex items-start gap-3 text-sm" data-plan-task={i.key}>
                  <AgentAvatar agent={i.agent} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium">{lookup(m, `agents.${i.agent}.name`)}</span> · {formatDate(String(i.result?.on), locale)}
                    </p>
                    <p>{agentResultText(i.result ?? {}, m, locale)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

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

/** An agent's task that can't go on without the user: what it needs, and where to give it. */
function WaitingItem({ item, m, locale }: { item: PlanItem; m: Messages; locale: Locale }) {
  const need = item.result?.need as Need;
  return (
    <li className="flex items-start gap-3 py-2.5 text-sm" data-plan-task={item.key} data-state="waiting">
      <AgentAvatar agent={item.agent} size="sm" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-xs font-medium text-muted-foreground">{lookup(m, `agents.${item.agent}.name`)}</p>
        <p>{agentResultText(item.result ?? {}, m, locale)}</p>
        <div className="flex flex-wrap items-center gap-x-4">
          <PlanTaskLink href={NEED_HREF[need]} label={m.planNeeds[need].cta} m={m} className="inline-flex items-center gap-1 py-1 font-medium text-primary underline-offset-4 hover:underline" />
          <TaskSkip id={item.id} text={planTaskText(item.key, item.params, m, locale)} skipped={false} />
        </div>
      </div>
    </li>
  );
}

/** `now`: in the list of what to do now, where a task can also be skipped. */
function Item({ item, m, locale, now = false }: { item: PlanItem; m: Messages; locale: Locale; now?: boolean }) {
  const t = m.planView;
  const text = planTaskText(item.key, item.params, m, locale);
  const done = item.state === "done";
  const skipped = item.state === "skipped";
  const yours = item.owner === "you";
  const toggle = item.tickable && !skipped;
  const inputId = `${now ? "now" : "all"}-${item.id}`;
  const href = yours && !done && !skipped ? planTaskHref(item.key) : null;
  const textClass = (done && yours) || skipped ? "text-muted-foreground line-through" : "";
  return (
    <li className="flex items-start gap-3 py-2.5 text-sm" data-plan-task={item.key} data-state={item.state}>
      {toggle ? (
        <TaskToggle id={item.id} inputId={inputId} done={done} />
      ) : yours ? (
        done ? <CircleCheck aria-label={t.done} className="size-6 shrink-0 text-success" /> : <Circle aria-hidden className="size-6 shrink-0 text-muted-foreground/60" />
      ) : (
        <AgentAvatar agent={item.agent} size="sm" />
      )}
      <div className="min-w-0 flex-1 space-y-0.5">
        {!yours && <p className="text-xs font-medium text-muted-foreground">{lookup(m, `agents.${item.agent}.name`)}</p>}
        {toggle ? (
          <label htmlFor={inputId} className={cn("block cursor-pointer", textClass)}>
            {text}
          </label>
        ) : (
          <p className={textClass}>{text}</p>
        )}
        {now && item.state === "late" && <p className="text-xs text-warning">{fmt(t.late, { n: item.week })}</p>}
        {skipped && <p className="text-xs text-muted-foreground">{t.skipped}</p>}
        {!yours && item.result && !skipped && <p className="text-muted-foreground">{agentResultText(item.result, m, locale)}</p>}
        {item.key === "requestCirbe" && now && !done && !skipped && <Explain question={t.whatCirbe}>{t.whatCirbeBody}</Explain>}
        {(skipped || (yours && (href || (now && !done)))) && (
          <div className="flex flex-wrap items-center gap-x-4">
            {href && <PlanTaskLink href={href} label={lookup(m, `planView.go.${item.key}`)} m={m} className="inline-flex items-center gap-1 py-1 font-medium text-primary underline-offset-4 hover:underline" />}
            {(skipped || (now && !done)) && <TaskSkip id={item.id} text={text} skipped={skipped} />}
          </div>
        )}
      </div>
    </li>
  );
}
