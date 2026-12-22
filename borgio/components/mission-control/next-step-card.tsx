import Link from "next/link";
import { ArrowRight, Loader2 } from "lucide-react";
import { ResumeButton } from "@/components/mission-control/resume-button";
import { PlanTaskLink } from "@/components/plan/plan-task-link";
import { NextTaskButtons } from "@/components/plan/next-task";
import { StartMissionButton } from "@/components/missions/start-mission-button";
import { Button } from "@/components/ui/button";
import { fmt, lookup, type Messages } from "@/lib/i18n";
import { formatEUR } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/types";
import type { NextStep } from "@/lib/next-step";
import { planTaskHref, planTaskText } from "@/lib/plan/text";

type Shown = Exclude<NextStep, { kind: "approve" }>;

/** The top of the home screen: one thing to do, why, and one button. Approvals have their own card. */
export function NextStepCard({ step, targetPriceCents, m, locale }: { step: Shown; targetPriceCents?: number; m: Messages; locale: Locale }) {
  const t = m.nextStep;
  const { title, body, action } = content();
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
      {action}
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

  function content(): { title: string; body: string; action: React.ReactNode } {
    switch (step.kind) {
      case "resume":
        return { title: t.resumeTitle, body: t.resumeBody, action: <ResumeButton /> };
      case "blocked":
        return { title: t.blockedTitle, body: fmt(t.blockedBody, { mission: lookup(m, `missionKinds.${step.mission}`) }), action: link("/app/settings#agentes", t.blockedCta) };
      case "todos":
        return { title: step.count === 1 ? t.todosTitleOne : fmt(t.todosTitle, { count: step.count }), body: t.todosBody, action: link("#tareas", t.todosCta) };
      case "add_costs":
        return { title: t.costsTitle, body: t.costsBody, action: link("/app/savings", t.costsCta) };
      case "complete_data":
        return {
          title: t.dataTitle,
          body: fmt(t.dataBody, { fields: step.fields.map((k) => lookup(m, `fields.${k}`)).join(", ") }),
          action: link("/app/passport", t.dataCta),
        };
      case "wait":
        return { title: t.waitTitle, body: fmt(t.waitBody, { mission: lookup(m, `missionKinds.${step.mission}`) }), action: link(`/app/missions/${step.missionId}`, t.waitCta) };
      case "start_plan":
        return {
          title: targetPriceCents ? fmt(t.planTitlePrice, { price: formatEUR(targetPriceCents, locale) }) : t.planTitle,
          body: t.planBody,
          action: <StartMissionButton kind="mortgage_ready_90" label={t.planCta} goTo />,
        };
      case "plan_finished":
        return { title: t.finishedTitle, body: t.finishedBody, action: <StartMissionButton kind="mortgage_ready_90" label={m.planView.again} goTo /> };
      case "plan_task": {
        const href = planTaskHref(step.task.key);
        const text = planTaskText(step.task.key, step.task.params, m, locale);
        return {
          title: text,
          body: step.task.state === "late" ? fmt(m.planView.late, { n: step.task.week }) : fmt(t.taskBody, { n: step.task.week }),
          action: (
            <div className="flex flex-wrap items-center gap-2">
              {href && (
                <Button asChild>
                  <PlanTaskLink href={href} label={lookup(m, `planView.go.${step.task.key}`)} m={m} />
                </Button>
              )}
              <NextTaskButtons key={step.task.id} id={step.task.id} text={text} tickable={step.task.tickable} variant={href ? "outline" : "default"} />
              {step.more > 0 && (
                <Link href="/app/mortgage" className="py-1 text-sm font-medium text-primary underline-offset-4 hover:underline">
                  {step.more === 1 ? t.taskMoreOne : fmt(t.taskMore, { count: step.more })}
                </Link>
              )}
            </div>
          ),
        };
      }
      case "upload_document":
        return {
          title: fmt(t.docTitle, { doc: lookup(m, `docTypes.${step.doc}`) }),
          body: step.missing === 1 ? t.docBodyOne : fmt(t.docBody, { count: step.missing }),
          action: link("/app/passport#documentos", t.docCta),
        };
      case "cut_spending":
        return { title: t.cutTitle, body: t.cutBody, action: <StartMissionButton kind="cut_spending" inputs={{ targetMonthlyCents: 20_000 }} label={t.cutCta} /> };
      case "all_set":
        return { title: t.doneTitle, body: t.doneBody, action: link("/app/chat", t.doneCta) };
    }
  }
}
