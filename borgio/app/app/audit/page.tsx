import type { Metadata } from "next";
import Link from "next/link";
import { ActivityFeed } from "@/components/mission-control/activity-feed";
import { PageContainer, PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { listAudit } from "@/features/missions/queries";
import { requireOnboardedViewer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.audit.title };
}

const PAGE = 50;

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ actor?: string; before?: string }> }) {
  await requireOnboardedViewer("/app/audit");
  const sp = await searchParams;
  const actor = sp.actor === "user" || sp.actor === "agent" ? sp.actor : undefined;
  const before = sp.before && /^\d+$/.test(sp.before) ? Number(sp.before) : undefined;
  const [{ m, locale }, rows] = await Promise.all([getI18n(), listAudit({ limit: PAGE, actor, before })]);
  const filters = [
    { key: undefined, label: m.audit.filterAll },
    { key: "agent", label: m.audit.filterAgents },
    { key: "user", label: m.audit.filterYou },
  ] as const;

  return (
    <PageContainer className="max-w-3xl">
      <PageHeader title={m.audit.title} description={m.audit.subtitle} />
      <nav className="flex gap-2" aria-label={m.audit.title}>
        {filters.map((f) => (
          <Button key={f.label} asChild size="sm" variant={actor === f.key ? "default" : "outline"}>
            <Link href={f.key ? `/app/audit?actor=${f.key}` : "/app/audit"} aria-current={actor === f.key ? "page" : undefined}>
              {f.label}
            </Link>
          </Button>
        ))}
      </nav>
      <Card>
        <CardContent>
          <ActivityFeed rows={rows} m={m} locale={locale} emptyText={m.audit.empty} />
        </CardContent>
      </Card>
      {rows.length === PAGE && (
        <Button asChild variant="outline" className={cn("w-full")}>
          <Link href={`/app/audit?${actor ? `actor=${actor}&` : ""}before=${rows[rows.length - 1].id}`}>{m.audit.loadMore}</Link>
        </Button>
      )}
    </PageContainer>
  );
}
