import { notFound } from "next/navigation";
import { ResumeButton } from "@/components/mission-control/resume-button";
import { ApprovalButtons } from "@/components/missions/approval-buttons";
import { MissionCard } from "@/components/missions/mission-card";
import { MissionResult } from "@/components/missions/mission-result";
import { PageContainer } from "@/components/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PlanProgress } from "@/components/plan/plan-progress";
import { getMission } from "@/features/missions/queries";
import { currentPlan } from "@/features/plan/queries";
import { requireOnboardedViewer } from "@/lib/auth";
import { lookup } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n/server";
import { provisionalResult } from "@/lib/missions/preview";

export default async function MissionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [viewer, { m, locale }] = await Promise.all([requireOnboardedViewer(), getI18n()]);
  const mission = await getMission(id);
  if (!mission) notFound();
  const plan = mission.kind === "mortgage_ready_90" ? await currentPlan() : null;
  const result = provisionalResult(mission);
  const running = plan?.missionId === mission.id ? plan : null;
  const pending = mission.approvals.find((a) => a.status === "pending");
  return (
    <PageContainer className="max-w-3xl">
      <h1 className="text-2xl font-semibold">{lookup(m, `missionKinds.${mission.kind}`)}</h1>
      {viewer.agentsPaused && mission.status === "running" && (
        <Alert variant="warning">
          <AlertDescription className="space-y-2">
            <p>{m.missionControl.pauseOn}</p>
            <ResumeButton />
          </AlertDescription>
        </Alert>
      )}
      {running && <PlanProgress plan={running} paused={viewer.agentsPaused} m={m} locale={locale} />}
      {result && (
        <Card data-testid="mission-result">
          <CardHeader>
            <CardTitle>{mission.result ? m.missionUi.resultTitle : m.missionUi.previewTitle}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <MissionResult kind={mission.kind} result={result} m={m} locale={locale} brief={Boolean(running)} />
            {pending && (
              <div className="rounded-lg border border-warning/40 bg-warning-soft p-4" data-testid="approval-item">
                <p className="font-medium">{lookup(m, `approvalActions.${pending.action}`)}</p>
                <p className="mb-3 text-sm text-muted-foreground">{lookup(m, `approvalExplain.${pending.action}`)}</p>
                <ApprovalButtons approvalId={pending.id} />
              </div>
            )}
          </CardContent>
        </Card>
      )}
      <MissionCard mission={mission} m={m} locale={locale} paused={viewer.agentsPaused} showApproval={!result} planRunning={running !== null && !running.view.finished} />
    </PageContainer>
  );
}
