import Link from "next/link";
import { CheckCircle2, Circle, CircleSlash, Hourglass, Loader2, Lock, XCircle } from "lucide-react";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import type { MissionWithSteps } from "@/features/missions/queries";
import type { StepRecord } from "@/lib/agents/types";
import { fmt, lookup, type Messages } from "@/lib/i18n";
import { formatDateTime } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/types";
import { evidenceLine, stepSummary } from "@/lib/missions/present";
import { cn } from "@/lib/utils";
import { ApprovalButtons } from "./approval-buttons";

const statusTone: Record<string, "success" | "warning" | "info" | "destructive" | "secondary"> = {
  running: "info",
  waiting_approval: "warning",
  blocked: "destructive",
  completed: "success",
  failed: "destructive",
  cancelled: "secondary",
};

function StepIcon({ step, working }: { step: StepRecord; working: boolean }) {
  if (working) return <Loader2 aria-hidden className="size-4 animate-spin text-primary" />;
  switch (step.status) {
    case "done":
    case "approved":
      return <CheckCircle2 aria-hidden className="size-4 text-success" />;
    case "waiting_approval":
      return <Hourglass aria-hidden className="size-4 text-warning" />;
    case "rejected":
    case "failed":
      return <XCircle aria-hidden className="size-4 text-destructive" />;
    case "blocked":
      return <Lock aria-hidden className="size-4 text-destructive" />;
    case "skipped":
      return <CircleSlash aria-hidden className="size-4 text-muted-foreground" />;
    default:
      return <Circle aria-hidden className="size-4 text-muted-foreground" />;
  }
}

export function missionProgress(m: MissionWithSteps): number {
  if (!m.steps.length) return 0;
  const finished = m.steps.filter((s) => ["done", "approved", "rejected", "skipped"].includes(s.status)).length;
  return Math.round((finished / m.steps.length) * 100);
}

export function MissionCard({
  mission,
  m,
  locale,
  paused,
  compact = false,
  brief = false,
  showApproval = !brief,
  planRunning = false,
  via = "mission_control",
}: {
  mission: MissionWithSteps;
  m: Messages;
  locale: Locale;
  paused: boolean;
  compact?: boolean;
  /** Home only: the two latest steps. */
  brief?: boolean;
  /** Off wherever the same approval already appears next to the card. */
  showApproval?: boolean;
  /** This mission's 90-day plan is the current one and still running. */
  planRunning?: boolean;
  via?: "mission_control" | "chat";
}) {
  const firstOpen = mission.steps.find((s) => s.status === "pending");
  const isRunning = mission.status === "running" && !paused;
  const pending = mission.approvals.find((a) => a.status === "pending");
  const started = mission.steps.filter((s) => s.status !== "pending" || (isRunning && firstOpen?.id === s.id));
  const steps = brief ? started.slice(-2) : compact ? started : mission.steps;
  // The mission that prepared an approved plan is over, but the plan has just begun.
  const planApproved = mission.kind === "mortgage_ready_90" && mission.status === "completed" && mission.result?.activated === true;
  const statusLabel = planApproved ? (planRunning ? m.planView.badge : m.planView.badgeApproved) : paused && mission.status === "running" ? m.missionStatus.paused : lookup(m, `missionStatus.${mission.status}`);

  return (
    <article className="rounded-xl border bg-card p-4 shadow-sm" data-testid="mission-card" data-mission-status={mission.status}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold leading-tight">{lookup(m, `missionKinds.${mission.kind}`)}</h3>
          <p className="text-xs text-muted-foreground">{fmt(m.missionUi.startedAt, { date: formatDateTime(mission.createdAt, locale) })}</p>
        </div>
        <Badge variant={paused && mission.status === "running" ? "secondary" : statusTone[mission.status]}>{statusLabel}</Badge>
      </header>
      {/* An approved plan has its own progress: a full bar here would say it's finished. */}
      {planApproved ? <div className="h-3" /> : <Progress value={missionProgress(mission)} className="my-3" aria-label={m.missionUi.stepsTitle} />}
      {brief && (
        <p className="mb-2 text-xs text-muted-foreground">
          {fmt(m.missionUi.stepCount, { done: mission.steps.filter((s) => ["done", "approved", "rejected", "skipped"].includes(s.status)).length, total: mission.steps.length })}
        </p>
      )}

      <ol className="space-y-2" aria-label={m.missionUi.stepsTitle}>
        {steps.map((step) => {
          const working = isRunning && firstOpen?.id === step.id;
          const summary = stepSummary(step, m, locale);
          return (
            <li key={step.id} className="flex gap-3" data-step={step.key} data-step-status={step.status}>
              <div className="mt-0.5 flex flex-col items-center">
                <StepIcon step={step} working={working} />
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <AgentAvatar agent={step.agent} size="sm" label={lookup(m, `agents.${step.agent}.name`)} />
                  <span className={cn("text-sm font-medium", step.status === "skipped" && "text-muted-foreground line-through")}>
                    {lookup(m, `steps.${step.key}`)}
                  </span>
                  {(working || !["done", "pending"].includes(step.status)) && (
                    <span className="text-xs text-muted-foreground">
                      {working ? m.stepStatus.running : lookup(m, `stepStatus.${step.status}`)}
                    </span>
                  )}
                </div>
                {summary && <p className="text-sm text-muted-foreground">{summary}</p>}
                {step.evidence.length > 0 && !compact && !brief && (
                  <details className="text-xs text-muted-foreground">
                    <summary className="cursor-pointer select-none underline-offset-2 hover:underline">{m.evidence.title}</summary>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5">
                      {step.evidence.map((e, i) => (
                        <li key={i}>{evidenceLine(e, m, locale)}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {pending && showApproval && (
        <div className="mt-4 rounded-lg border border-warning/40 bg-warning-soft p-3">
          <p className="text-sm font-medium">{lookup(m, `approvalActions.${pending.action}`)}</p>
          <p className="mb-3 text-xs text-muted-foreground">{lookup(m, `approvalExplain.${pending.action}`)}</p>
          <ApprovalButtons approvalId={pending.id} via={via} />
        </div>
      )}
      {mission.status === "blocked" && <p className="mt-3 text-sm text-destructive">{m.missionUi.blockedNotice}</p>}
      {(compact || brief) && (
        <Link href={`/app/missions/${mission.id}`} className="mt-3 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
          {m.missionUi.viewMission}
        </Link>
      )}
    </article>
  );
}
