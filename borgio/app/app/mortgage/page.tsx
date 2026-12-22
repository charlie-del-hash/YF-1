import type { Metadata } from "next";
import Link from "next/link";
import { MissionResult } from "@/components/missions/mission-result";
import { StartMissionButton } from "@/components/missions/start-mission-button";
import { MortgageSimulator, type SimulatorInitial } from "@/components/mortgage/simulator";
import { PageContainer, PageHeader } from "@/components/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { listMissions } from "@/features/missions/queries";
import { getGoals, getPassport } from "@/features/passport/queries";
import { PlanProgress } from "@/components/plan/plan-progress";
import { currentPlan } from "@/features/plan/queries";
import { requireOnboardedViewer } from "@/lib/auth";
import { availableForPurchase } from "@/lib/calculators/affordability";
import { assumptionsFor, DEFAULT_ASSUMPTIONS } from "@/lib/calculators/assumptions";
import { effectiveTermYears } from "@/lib/calculators/mortgage";
import { lookup } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n/server";
import { numberField } from "@/lib/passport/fields";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.nav.mortgage };
}

export default async function MortgagePage() {
  const viewer = await requireOnboardedViewer("/app/mortgage");
  const [{ m, locale }, passport, goals, missions, plan] = await Promise.all([
    getI18n(),
    getPassport(viewer.id),
    getGoals(),
    listMissions({ kinds: ["mortgage_ready_90"], limit: 1 }),
    currentPlan(),
  ]);

  const reserve = goals.find((g) => g.kind === "emergency_fund")?.savedCents ?? 0;
  const age = numberField(passport, "personal.age");
  const income = numberField(passport, "employment.net_monthly_income");
  const savings = numberField(passport, "accounts.liquid_savings");
  const initial: SimulatorInitial = {
    priceCents: numberField(passport, "goals.target_home_price") ?? 22_000_000,
    savingsCents: availableForPurchase(savings ?? 0, reserve),
    incomeCents: income ?? 0,
    debtsCents: numberField(passport, "debts.monthly_payments") ?? 0,
    termYears: effectiveTermYears(DEFAULT_ASSUMPTIONS.defaultTermYears, age, DEFAULT_ASSUMPTIONS),
    maxTermYears: age !== undefined ? Math.max(5, Math.min(40, DEFAULT_ASSUMPTIONS.maxAgeAtEnd - age)) : 40,
    reserveCents: reserve,
    region: assumptionsFor(passport).region,
  };
  const mission = missions[0];
  const missionActive = mission && !["completed", "failed", "cancelled"].includes(mission.status);
  // Say what the plan is really waiting for: the user, a permission, or the agents.
  const missionNote = !missionActive
    ? m.missionUi.noMissions
    : mission.status === "waiting_approval"
      ? m.mortgage.planReady
      : mission.status === "blocked"
        ? m.missionUi.blockedNotice
        : viewer.agentsPaused
          ? m.nextStep.resumeTitle
          : m.mortgage.planPending;

  return (
    <PageContainer>
      <PageHeader title={m.mortgage.title} description={m.mortgage.subtitle} />
      {(income === undefined || savings === undefined) && (
        <Alert variant="info">
          <AlertDescription>
            {m.mortgage.needsPassport}{" "}
            <Link href="/app/passport" className="font-medium underline">
              {m.nav.passport}
            </Link>
          </AlertDescription>
        </Alert>
      )}

      {/* A newer mission still being worked out comes before the plan it would replace. */}
      {plan && !missionActive ? (
        <PlanProgress plan={plan} paused={viewer.agentsPaused} m={m} locale={locale} />
      ) : (
      <Card className="border-primary/30 bg-accent/40">
        <CardHeader className="gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <CardTitle>{m.mortgage.missionTitle}</CardTitle>
            <CardDescription>{m.mortgage.missionBody}</CardDescription>
          </div>
          {mission ? (
            <div className="flex items-center gap-2">
              <Badge variant="secondary">{lookup(m, `missionStatus.${mission.status}`)}</Badge>
              <Button asChild size="sm" variant="outline">
                <Link href={`/app/missions/${mission.id}`}>{m.mortgage.missionView}</Link>
              </Button>
            </div>
          ) : (
            <StartMissionButton kind="mortgage_ready_90" label={m.mortgage.missionStart} goTo />
          )}
        </CardHeader>
        {mission && (
          <CardContent className="space-y-3">
            {mission.result ? (
              <>
                <h2 className="font-semibold">{m.mortgage.planTitle}</h2>
                <MissionResult kind="mortgage_ready_90" result={mission.result} m={m} locale={locale} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                {missionNote}
              </p>
            )}
            {mission.status === "completed" && (
              <StartMissionButton kind="mortgage_ready_90" label={m.mortgage.missionStart} variant="outline" size="sm" goTo />
            )}
          </CardContent>
        )}
      </Card>
      )}

      <div id="simulador" className="scroll-mt-20">
        <MortgageSimulator initial={initial} />
      </div>
    </PageContainer>
  );
}
