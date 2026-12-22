import Link from "next/link";
import { ArrowRight, Loader2 } from "lucide-react";
import { ResumeButton } from "@/components/mission-control/resume-button";
import { PlanTaskLink } from "@/components/plan/plan-task-link";
import { NextTaskButtons } from "@/components/plan/next-task";
import { StartMissionButton } from "@/components/missions/start-mission-button";
import { Button } from "@/components/ui/button";
import { fmt, lookup, type Messages } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/types";
import { nextStepText, type ShownStep } from "@/lib/next-step-text";
import { NEED_HREF, planTaskHref } from "@/lib/plan/text";

/** The top of the home screen: one thing to do, why, and one button. Approvals have their own card. */
export function NextStepCard({ step, targetPriceCents, m, locale }: { step: ShownStep; targetPriceCents?: number; m: Messages; locale: Locale }) {
  const t = m.nextStep;
  const { title, body } = nextStepText(step, m, locale, targetPriceCents);
  return (
    <section aria-labelledby="next-step-title" className="space-y-3 rounded-2xl border border-primary/30 bg-accent p-5" data-testid="next-step" data-step-kind={step.kind}>
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">{t.label}</p>
        <h2 id="next-step-title" tabIndex={-1} className="outline-none flex items-center gap-2 text-lg font-semibold leading-snug">
          {step.kind === "wait" && <Loader2 aria-hidden className="size-5 shrink-0 animate-spin text-primary motion-reduce:animate-none" />}
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{body}</p>
      </div>
      {actionFor()}
    </section>
  );

  function link(href: string, label: string) {
    return (
      <Button asChild>
        <Link href={href}>
          {label}
          <ArrowRight />
        </Link>
      </Button>
    );
  }

  function actionFor(): React.ReactNode {
    switch (step.kind) {
      case "resume":
        return <ResumeButton />;
      case "blocked":
        return link("/app/settings#agentes", t.blockedCta);
      case "todos":
        return link("#tareas", t.todosCta);
      case "add_costs":
        return link("/app/savings", t.costsCta);
      case "complete_data":
        return link("/app/passport", t.dataCta);
      case "wait":
        return link(`/app/missions/${step.missionId}`, t.waitCta);
      case "start_plan":
        return <StartMissionButton kind="mortgage_ready_90" label={t.planCta} goTo />;
      case "plan_finished":
        return <StartMissionButton kind="mortgage_ready_90" label={m.planView.again} goTo />;
      case "plan_task": {
        const href = planTaskHref(step.task.key);
        return (
          <div className="flex flex-wrap items-center gap-2">
            {href && (
              <Button asChild>
                <PlanTaskLink href={href} label={lookup(m, `planView.go.${step.task.key}`)} m={m} />
              </Button>
            )}
            <NextTaskButtons key={step.task.id} id={step.task.id} text={title} tickable={step.task.tickable} variant={href ? "outline" : "default"} />
            {step.more > 0 && (
              <Link href="/app/mortgage" className="py-1 text-sm font-medium text-primary underline-offset-4 hover:underline">
                {step.more === 1 ? t.taskMoreOne : fmt(t.taskMore, { count: step.more })}
              </Link>
            )}
          </div>
        );
      }
      case "agent_waiting":
        return (
          <div className="flex flex-wrap items-center gap-2">
            {link(NEED_HREF[step.need], m.planNeeds[step.need].cta)}
            <NextTaskButtons key={step.task.id} id={step.task.id} text={title} tickable={false} variant="outline" />
          </div>
        );
      case "upload_document":
        return link("/app/passport#documentos", t.docCta);
      case "cut_spending":
        return <StartMissionButton kind="cut_spending" inputs={{ targetMonthlyCents: 20_000 }} label={t.cutCta} />;
      case "all_set":
        return link("/app/chat", t.doneCta);
    }
  }
}
