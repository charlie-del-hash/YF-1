import { Alert, AlertDescription } from "@/components/ui/alert";
import { formatDate } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { legalDoc, type LegalKey } from "@/lib/legal/content";

export async function LegalPage({ doc }: { doc: LegalKey }) {
  const { m, locale } = await getI18n();
  const d = legalDoc(doc, locale);
  return (
    <article className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{d.title}</h1>
        <p className="text-sm text-muted-foreground">{formatDate(d.updated, locale)}</p>
      </header>
      <Alert variant="warning">
        <AlertDescription>{m.legal.draftNotice}</AlertDescription>
      </Alert>
      {d.sections.map((s) => (
        <section key={s.heading} className="space-y-2">
          <h2 className="text-lg font-semibold">{s.heading}</h2>
          {s.body.length > 1 ? (
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              {s.body.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{s.body[0]}</p>
          )}
        </section>
      ))}
    </article>
  );
}
