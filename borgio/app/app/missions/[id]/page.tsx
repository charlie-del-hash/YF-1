import { notFound } from "next/navigation";
import { MissionCard } from "@/components/missions/mission-card";
import { MissionResult } from "@/components/missions/mission-result";
import { PageContainer } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getMission } from "@/features/missions/queries";
import { requireOnboardedViewer } from "@/lib/auth";
import { lookup } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n/server";

export default async function MissionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [viewer, { m, locale }] = await Promise.all([requireOnboardedViewer(), getI18n()]);
  const mission = await getMission(id);
  if (!mission) notFound();
  return (
    <PageContainer className="max-w-3xl">
      <h1 className="text-2xl font-semibold">{lookup(m, `missionKinds.${mission.kind}`)}</h1>
      {mission.result && (
        <Card>
          <CardHeader>
            <CardTitle>{m.missionUi.resultTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            <MissionResult kind={mission.kind} result={mission.result} m={m} locale={locale} />
          </CardContent>
        </Card>
      )}
      <MissionCard mission={mission} m={m} locale={locale} paused={viewer.agentsPaused} />
    </PageContainer>
  );
}
