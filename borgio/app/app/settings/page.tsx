import type { Metadata } from "next";
import { Download } from "lucide-react";
import { LanguageSwitch } from "@/components/language-switch";
import { AgentPermissionsPanel } from "@/components/mission-control/agent-permissions";
import { PauseSwitch } from "@/components/mission-control/pause-switch";
import { PageContainer, PageHeader } from "@/components/page-header";
import { DeleteAccountForm, NameForm } from "@/components/settings/settings-forms";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireOnboardedViewer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.settings.title };
}

export default async function SettingsPage() {
  const [viewer, { m }] = await Promise.all([requireOnboardedViewer("/app/settings"), getI18n()]);
  const t = m.settings;
  return (
    <PageContainer className="max-w-2xl">
      <PageHeader title={t.title} />
      {!viewer.isDemo && (
        <Card>
          <CardHeader>
            <CardTitle>{t.profileTitle}</CardTitle>
            {viewer.email && <CardDescription>{viewer.email}</CardDescription>}
          </CardHeader>
          <CardContent>
            <NameForm initial={viewer.displayName ?? ""} />
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>{t.languageTitle}</CardTitle>
          <CardDescription>{t.languageBody}</CardDescription>
        </CardHeader>
        <CardContent>
          <LanguageSwitch />
        </CardContent>
      </Card>
      <Card id="agentes" className="scroll-mt-20">
        <CardHeader>
          <CardTitle>{m.missionControl.agentsTitle}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <PauseSwitch paused={viewer.agentsPaused} />
          <AgentPermissionsPanel permissions={viewer.agentPermissions} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t.dataTitle}</CardTitle>
          <CardDescription>{t.dataBody}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <a href="/api/export" data-testid="export-data">
              <Download />
              {t.export}
            </a>
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t.consentTitle}</CardTitle>
          <CardDescription>{t.consentBody}</CardDescription>
        </CardHeader>
      </Card>
      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-destructive">{t.deleteTitle}</CardTitle>
          <CardDescription>{viewer.isDemo ? t.deleteDemoBody : t.deleteBody}</CardDescription>
        </CardHeader>
        <CardContent>
          <DeleteAccountForm />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
