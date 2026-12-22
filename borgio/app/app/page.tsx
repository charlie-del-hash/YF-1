import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, MessageCircle } from "lucide-react";
import { ActivityFeed } from "@/components/mission-control/activity-feed";
import { NextStepCard } from "@/components/mission-control/next-step-card";
import { PauseSwitch } from "@/components/mission-control/pause-switch";
import { RealtimeRefresh } from "@/components/mission-control/realtime-refresh";
import { TaskBoard } from "@/components/mission-control/task-board";
import { ApprovalButtons } from "@/components/missions/approval-buttons";
import { MissionCard } from "@/components/missions/mission-card";
import { StartMissionButton } from "@/components/missions/start-mission-button";
import { PageContainer } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { listAudit, listMissions, listTodos, pendingApprovals } from "@/features/missions/queries";
import { valueMetrics } from "@/features/missions/value";
import { getDocuments, getPassport } from "@/features/passport/queries";
import { requireOnboardedViewer } from "@/lib/auth";
import { fmt, lookup } from "@/lib/i18n";
import { formatDate, formatEUR, formatNumber } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { nextStep } from "@/lib/next-step";
import { numberField } from "@/lib/passport/fields";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.nav.missionControl };
}

function Stat({ label, value, hint, testId }: { label: string; value: string; hint: string; testId: string }) {
  return (
    <div data-testid={testId}>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd>
        <span className="block text-xl font-semibold tabular-nums">{value}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </dd>
    </div>
  );
}

/**
 * Home / Mission Control. One thing to do comes first (approvals, or the next
 * step), then what the agents are doing. Anything empty stays off the page
 * (DECISIONS.md D37).
 */
export default async function MissionControlPage() {
  const viewer = await requireOnboardedViewer("/app");
  const [{ m, locale }, passport, documents, missions, approvals, tasks, audit] = await Promise.all([
    getI18n(),
    getPassport(viewer.id),
    getDocuments(),
    listMissions({ limit: 12 }),
    pendingApprovals(),
    listTodos(),
    listAudit({ limit: 5 }),
  ]);
  const value = await valueMetrics(passport);
  const mc = m.missionControl;
  const active = missions.filter((x) => ["running", "waiting_approval", "blocked"].includes(x.status));
  const recent = missions.filter((x) => x.status === "completed").slice(0, 3);
  const missionKindById = new Map(missions.map((x) => [x.id, x.kind]));
  const lastPlan = missions.find((x) => x.kind === "mortgage_ready_90" && x.status === "completed" && x.result?.status !== "needs_data");

  const step = nextStep({
    passport,
    documentTypes: documents.map((d) => d.docType),
    canUpload: !viewer.isAnonymous,
    paused: viewer.agentsPaused,
    pendingApprovals: approvals.length,
    working: active.filter((x) => x.status === "running").map((x) => ({ id: x.id, kind: x.kind })),
    plan: !lastPlan ? "none" : lastPlan.result?.activated === true ? "active" : "declined",
    cutsReviewed: missions.some((x) => x.kind === "cut_spending" && x.status === "completed"),
  });
  const targetPrice = numberField(passport, "goals.target_home_price");
  const others = [
    { kind: "mortgage_ready_90", label: m.missionKinds.mortgage_ready_90 },
    { kind: "mortgage_readiness", label: m.missionKinds.mortgage_readiness },
    { kind: "cut_spending", label: mc.startCut, inputs: { targetMonthlyCents: 20_000 } },
    { kind: "emergency_fund", label: mc.startEmergency, inputs: { targetCents: 1_000_000 } },
    { kind: "document_collection", label: m.missionKinds.document_collection },
  ] as const;
  const proposed = step.kind === "start_plan" ? "mortgage_ready_90" : step.kind === "cut_spending" ? "cut_spending" : null;
  const busyKinds = new Set<string>(active.map((x) => x.kind));
  const hasValue = value.foundMonthlyCents > 0 || value.missionsCompleted > 0;
  const openTasks = tasks.some((t) => t.status !== "done");

  return (
    <PageContainer>
      <RealtimeRefresh userId={viewer.id} />
      <h1 className="text-2xl font-semibold tracking-tight">
        {viewer.displayName ? fmt(mc.greeting, { name: viewer.displayName.split(" ")[0] }) : mc.greetingAnon}
      </h1>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          {step.kind === "approve" ? (
            <section aria-labelledby="approvals-title" className="space-y-2" data-testid="approvals-inbox">
              <h2 id="approvals-title" className="flex items-center gap-2 text-lg font-semibold">
                {mc.approvalsTitle}
                <Badge variant="warning">{approvals.length}</Badge>
              </h2>
              <ul className="space-y-3">
                {approvals.map((a) => (
                  <li key={a.id} className="rounded-2xl border border-warning/40 bg-warning-soft p-5" data-testid="approval-item">
                    <p className="text-xs font-medium text-muted-foreground">
                      {lookup(m, `agents.${a.agent}.name`)}
                      {a.missionId && missionKindById.get(a.missionId) ? ` · ${lookup(m, `missionKinds.${missionKindById.get(a.missionId)}`)}` : ""}
                    </p>
                    <p className="font-semibold">{lookup(m, `approvalActions.${a.action}`)}</p>
                    <p className="mb-3 text-sm text-muted-foreground">{lookup(m, `approvalExplain.${a.action}`)}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <ApprovalButtons approvalId={a.id} />
                      {a.missionId && (
                        <Link href={`/app/missions/${a.missionId}`} className="py-1 text-sm font-medium text-primary underline-offset-4 hover:underline">
                          {m.missionUi.viewMission}
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <NextStepCard step={step} targetPriceCents={targetPrice} m={m} locale={locale} />
          )}

          <Link
            href="/app/chat"
            className="flex items-center gap-3 rounded-full border bg-card px-4 py-3 text-sm text-muted-foreground shadow-xs hover:border-primary/40"
            data-testid="ask-agents"
          >
            <MessageCircle aria-hidden className="size-5 text-primary" />
            {mc.askPlaceholder}
          </Link>

          {active.length > 0 && (
            <section aria-labelledby="missions-title" className="space-y-2">
              <h2 id="missions-title" className="text-lg font-semibold">{mc.missionsTitle}</h2>
              <div className="space-y-3">
                {active.map((mission) => (
                  <MissionCard key={mission.id} mission={mission} m={m} locale={locale} paused={viewer.agentsPaused} brief />
                ))}
              </div>
            </section>
          )}

          <section aria-labelledby="start-title" className="space-y-2">
            <h2 id="start-title" className="text-lg font-semibold">{mc.startTitle}</h2>
            <div className="flex flex-wrap gap-2">
              {others.filter((o) => o.kind !== proposed && !busyKinds.has(o.kind)).map((o) => (
                <StartMissionButton key={o.kind} kind={o.kind} inputs={"inputs" in o ? o.inputs : undefined} label={o.label} size="sm" variant="outline" />
              ))}
            </div>
          </section>

          {hasValue && (
            <Card>
              <CardHeader>
                <CardTitle>{mc.valueTitle}</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <Stat
                    testId="value-found"
                    label={mc.valueFound}
                    value={`${formatEUR(value.foundMonthlyCents, locale)}${m.common.perMonth}`}
                    hint={fmt(mc.valueFoundHint, { approved: formatEUR(value.approvedMonthlyCents, locale), confirmed: formatEUR(value.confirmedMonthlyCents, locale) })}
                  />
                  <Stat testId="value-steps" label={mc.valueTasks} value={String(value.stepsCompleted)} hint={fmt(mc.valueTasksHint, { missions: value.missionsCompleted })} />
                  <Stat testId="value-hours" label={mc.valueHours} value={formatNumber(value.hoursSaved, locale, 1)} hint={mc.valueHoursHint} />
                  <Stat testId="value-passport" label={mc.valueVerified} value={`${value.passportScore}%`} hint={fmt(mc.valueVerifiedHint, { verified: value.passportVerified })} />
                </dl>
              </CardContent>
            </Card>
          )}

          {openTasks && (
            <section aria-labelledby="board-title" className="space-y-2">
              <h2 id="board-title" className="text-lg font-semibold">{mc.boardTitle}</h2>
              <TaskBoard tasks={tasks} m={m} locale={locale} />
            </section>
          )}
        </div>

        <div className="space-y-6">
          <PauseSwitch paused={viewer.agentsPaused} permissionsLink />
          <Card>
            <CardHeader>
              <CardTitle>{mc.feedTitle}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <ActivityFeed rows={audit} m={m} locale={locale} emptyText={mc.feedEmpty} />
              <Link href="/app/audit" className="inline-block py-1 text-sm font-medium text-primary underline-offset-4 hover:underline">
                {mc.auditLink}
              </Link>
            </CardContent>
          </Card>
          {recent.length > 0 && (
            <section aria-labelledby="recent-title" className="space-y-2">
              <h2 id="recent-title" className="text-lg font-semibold">{mc.recentTitle}</h2>
              <ul className="divide-y rounded-xl border bg-card shadow-sm">
                {recent.map((x) => (
                  <li key={x.id}>
                    <Link href={`/app/missions/${x.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted" data-testid="recent-mission">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{lookup(m, `missionKinds.${x.kind}`)}</span>
                        <span className="text-xs text-muted-foreground">{formatDate(x.completedAt ?? x.createdAt, locale)}</span>
                      </span>
                      <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </PageContainer>
  );
}
