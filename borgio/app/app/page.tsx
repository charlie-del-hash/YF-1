import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Clock, IdCard, PiggyBank } from "lucide-react";
import { ActivityFeed } from "@/components/mission-control/activity-feed";
import { AgentPermissionsPanel } from "@/components/mission-control/agent-permissions";
import { PauseSwitch } from "@/components/mission-control/pause-switch";
import { RealtimeRefresh } from "@/components/mission-control/realtime-refresh";
import { TaskBoard } from "@/components/mission-control/task-board";
import { ApprovalButtons } from "@/components/missions/approval-buttons";
import { MissionCard } from "@/components/missions/mission-card";
import { StartMissionButton } from "@/components/missions/start-mission-button";
import { PageContainer } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { listAudit, listMissions, listTasks, pendingApprovals } from "@/features/missions/queries";
import { valueMetrics } from "@/features/missions/value";
import { getPassport } from "@/features/passport/queries";
import { requireOnboardedViewer } from "@/lib/auth";
import { fmt, lookup } from "@/lib/i18n";
import { formatEUR, formatNumber } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.nav.missionControl };
}

function Stat({ icon: Icon, label, value, hint, testId }: { icon: typeof Clock; label: string; value: string; hint: string; testId: string }) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm" data-testid={testId}>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Icon aria-hidden className="size-4 text-primary" />
        {label}
      </div>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

export default async function MissionControlPage() {
  const viewer = await requireOnboardedViewer("/app");
  const [{ m, locale }, passport, missions, approvals, tasks, audit] = await Promise.all([
    getI18n(),
    getPassport(viewer.id),
    listMissions({ limit: 12 }),
    pendingApprovals(),
    listTasks(),
    listAudit({ limit: 15 }),
  ]);
  const value = await valueMetrics(passport);
  const mc = m.missionControl;
  const active = missions.filter((x) => ["running", "waiting_approval", "blocked"].includes(x.status));
  const recent = missions.filter((x) => x.status === "completed").slice(0, 3);
  const missionKindById = new Map(missions.map((x) => [x.id, x.kind]));

  return (
    <PageContainer>
      <RealtimeRefresh userId={viewer.id} />
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {viewer.displayName ? fmt(mc.greeting, { name: viewer.displayName.split(" ")[0] }) : mc.greetingAnon}
        </h1>
        <p className="text-sm text-muted-foreground">{mc.subtitle}</p>
      </div>

      <PauseSwitch paused={viewer.agentsPaused} />

      <section aria-labelledby="value-title" className="space-y-2">
        <h2 id="value-title" className="text-lg font-semibold">{mc.valueTitle}</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            icon={PiggyBank}
            testId="value-found"
            label={mc.valueFound}
            value={`${formatEUR(value.foundMonthlyCents, locale)}${m.common.perMonth}`}
            hint={fmt(mc.valueFoundHint, { approved: formatEUR(value.approvedMonthlyCents, locale), confirmed: formatEUR(value.confirmedMonthlyCents, locale) })}
          />
          <Stat icon={CheckCircle2} testId="value-steps" label={mc.valueTasks} value={String(value.stepsCompleted)} hint={fmt(mc.valueTasksHint, { missions: value.missionsCompleted })} />
          <Stat icon={Clock} testId="value-hours" label={mc.valueHours} value={formatNumber(value.hoursSaved, locale, 1)} hint={mc.valueHoursHint} />
          <Stat icon={IdCard} testId="value-passport" label={mc.valueVerified} value={`${value.passportScore}%`} hint={fmt(mc.valueVerifiedHint, { verified: value.passportVerified })} />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <section aria-labelledby="approvals-title" className="space-y-2" data-testid="approvals-inbox">
            <h2 id="approvals-title" className="flex items-center gap-2 text-lg font-semibold">
              {mc.approvalsTitle}
              {approvals.length > 0 && <Badge variant="warning">{approvals.length}</Badge>}
            </h2>
            {approvals.length === 0 ? (
              <p className="text-sm text-muted-foreground">{mc.approvalsEmpty}</p>
            ) : (
              <ul className="space-y-3">
                {approvals.map((a) => (
                  <li key={a.id} className="rounded-xl border border-warning/40 bg-warning-soft p-4" data-testid="approval-item">
                    <p className="text-xs font-medium text-muted-foreground">
                      {lookup(m, `agents.${a.agent}.name`)}
                      {a.missionId && missionKindById.get(a.missionId) ? ` · ${lookup(m, `missionKinds.${missionKindById.get(a.missionId)}`)}` : ""}
                    </p>
                    <p className="font-medium">{lookup(m, `approvalActions.${a.action}`)}</p>
                    <p className="mb-3 text-sm text-muted-foreground">{lookup(m, `approvalExplain.${a.action}`)}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <ApprovalButtons approvalId={a.id} />
                      {a.missionId && (
                        <Link href={`/app/missions/${a.missionId}`} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
                          {m.missionUi.viewMission}
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="missions-title" className="space-y-2">
            <h2 id="missions-title" className="text-lg font-semibold">{mc.missionsTitle}</h2>
            {active.length === 0 ? (
              <p className="text-sm text-muted-foreground">{mc.missionsEmpty}</p>
            ) : (
              <div className="space-y-3">
                {active.map((mission) => (
                  <MissionCard key={mission.id} mission={mission} m={m} locale={locale} paused={viewer.agentsPaused} compact />
                ))}
              </div>
            )}
          </section>

          <section aria-labelledby="start-title" className="space-y-2">
            <h2 id="start-title" className="text-lg font-semibold">{mc.startTitle}</h2>
            <div className="flex flex-wrap gap-2">
              <StartMissionButton kind="mortgage_ready_90" label={m.missionKinds.mortgage_ready_90} size="sm" />
              <StartMissionButton kind="mortgage_readiness" label={m.missionKinds.mortgage_readiness} size="sm" variant="outline" />
              <StartMissionButton kind="cut_spending" inputs={{ targetMonthlyCents: 20000 }} label={mc.startCut} size="sm" variant="outline" />
              <StartMissionButton kind="emergency_fund" inputs={{ targetCents: 1_000_000 }} label={mc.startEmergency} size="sm" variant="outline" />
              <StartMissionButton kind="document_collection" label={m.missionKinds.document_collection} size="sm" variant="outline" />
            </div>
          </section>

          {recent.length > 0 && (
            <section aria-labelledby="recent-title" className="space-y-2">
              <h2 id="recent-title" className="text-lg font-semibold">{mc.recentTitle}</h2>
              <div className="space-y-3">
                {recent.map((mission) => (
                  <MissionCard key={mission.id} mission={mission} m={m} locale={locale} paused={viewer.agentsPaused} compact />
                ))}
              </div>
            </section>
          )}

          <section aria-labelledby="board-title" className="space-y-2">
            <h2 id="board-title" className="text-lg font-semibold">{mc.boardTitle}</h2>
            <TaskBoard tasks={tasks} m={m} locale={locale} />
          </section>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>{mc.feedTitle}</CardTitle>
              <Badge variant="success">
                <span className="size-1.5 rounded-full bg-success" aria-hidden /> {mc.feedLive}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              <ActivityFeed rows={audit} m={m} locale={locale} emptyText={mc.feedEmpty} />
              <Link href="/app/audit" className="inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
                {mc.auditLink}
              </Link>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{mc.agentsTitle}</CardTitle>
            </CardHeader>
            <CardContent>
              <AgentPermissionsPanel permissions={viewer.agentPermissions} />
            </CardContent>
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}
