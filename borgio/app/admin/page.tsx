import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark, BrandName } from "@/components/brand";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth";
import { fmt, lookup } from "@/lib/i18n";
import { formatDateTime } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-muted-foreground">
            {head.map((h) => (
              <th key={h} scope="col" className="py-1 pr-3 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t">
              {r.map((c, j) => (
                <td key={j} className="py-1.5 pr-3">{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Role-gated internal view (404 for everyone else, DECISIONS.md D25).
 * Rows come through the admin's own session — RLS lets `is_admin()` read
 * everything — except emails, which live in auth.users, and the server
 * error log (D35), which only the service role can read.
 */
export default async function AdminPage() {
  await requireAdmin();
  const [{ m, locale }, supabase] = await Promise.all([getI18n(), createClient()]);
  const t = m.admin;
  const admin = createAdminClient();
  const [{ data: profiles }, { data: waitlist }, { data: missions }, { data: audit }, users, { data: errors }] = await Promise.all([
    supabase.from("profiles").select("id, display_name, role, is_demo, created_at").order("created_at", { ascending: false }).limit(50),
    supabase.from("waitlist").select("email, locale, source, created_at").order("created_at", { ascending: false }).limit(50),
    supabase.from("missions").select("id, user_id, kind, status, created_at").order("created_at", { ascending: false }).limit(50),
    supabase.from("audit_log").select("id, user_id, actor, event, created_at").order("id", { ascending: false }).limit(50),
    admin.auth.admin.listUsers({ perPage: 200 }),
    admin.rpc("recent_app_errors", { p_limit: 20 }),
  ]);
  const emails = new Map((users.data?.users ?? []).map((u) => [u.id, u.email ?? ""]));
  const short = (id: string) => id.slice(0, 8);

  return (
    <main id="main" className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <header className="flex items-center gap-3">
        <Link href="/app" className="flex items-center gap-2"><BrandMark /><BrandName /></Link>
        <h1 className="text-2xl font-semibold">{t.title}</h1>
      </header>
      <p className="text-sm text-muted-foreground">
        {t.subtitle} ·{" "}
        {fmt(t.totals, {
          users: profiles?.filter((p) => !p.is_demo).length ?? 0,
          demo: profiles?.filter((p) => p.is_demo).length ?? 0,
          waitlist: waitlist?.length ?? 0,
          missions: missions?.length ?? 0,
        })}
      </p>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>{t.users}</CardTitle></CardHeader><CardContent>
          <Table empty={t.empty} head={[t.email, t.role, t.created]} rows={(profiles ?? []).map((p) => [
            <span key="e">{emails.get(p.id) || p.display_name || short(p.id)} {p.is_demo && <Badge variant="secondary">{t.demo}</Badge>}</span>,
            p.role,
            formatDateTime(p.created_at, locale),
          ])} />
        </CardContent></Card>
        <Card><CardHeader><CardTitle>{t.waitlist}</CardTitle></CardHeader><CardContent>
          <Table empty={t.empty} head={[t.email, t.source, t.created]} rows={(waitlist ?? []).map((w) => [w.email, w.source, formatDateTime(w.created_at, locale)])} />
        </CardContent></Card>
        <Card><CardHeader><CardTitle>{t.missions}</CardTitle></CardHeader><CardContent>
          <Table empty={t.empty} head={[t.kind, t.status, t.user, t.created]} rows={(missions ?? []).map((x) => [lookup(m, `missionKinds.${x.kind}`), lookup(m, `missionStatus.${x.status}`), short(x.user_id), formatDateTime(x.created_at, locale)])} />
        </CardContent></Card>
        <Card><CardHeader><CardTitle>{t.audit}</CardTitle></CardHeader><CardContent>
          <Table empty={t.empty} head={[t.event, t.user, t.created]} rows={(audit ?? []).map((a) => [`${a.actor} · ${a.event}`, short(a.user_id), formatDateTime(a.created_at, locale)])} />
        </CardContent></Card>
      </div>
      <Card data-testid="admin-errors"><CardHeader><CardTitle>{t.errors}</CardTitle></CardHeader><CardContent className="space-y-2">
        <p className="text-sm text-muted-foreground">{t.errorsHint}</p>
        <Table empty={t.errorsEmpty} head={[t.created, t.kind, t.path, t.message]} rows={(errors ?? []).map((e) => [
          formatDateTime(e.created_at, locale),
          e.kind,
          <code key="p" className="break-all text-xs">{e.path ?? "—"}</code>,
          <span key="m" className="break-words">{e.message}</span>,
        ])} />
      </CardContent></Card>
    </main>
  );
}
