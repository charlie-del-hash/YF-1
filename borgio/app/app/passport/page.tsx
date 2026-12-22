import type { Metadata } from "next";
import { FileDown, Share2 } from "lucide-react";
import { StartMissionButton } from "@/components/missions/start-mission-button";
import { PageContainer, PageHeader } from "@/components/page-header";
import { CompletenessRing } from "@/components/passport/completeness-ring";
import { DocumentsPanel } from "@/components/passport/documents-panel";
import { FieldEditor, VerifyWithDocument } from "@/components/passport/field-editor";
import { ProvenanceBadge } from "@/components/passport/provenance-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDocuments, getPassport } from "@/features/passport/queries";
import { requireOnboardedViewer } from "@/lib/auth";
import { requiredDocuments } from "@/lib/calculators/readiness";
import { fmt, lookup } from "@/lib/i18n";
import { formatDate } from "@/lib/i18n/format";
import { getI18n } from "@/lib/i18n/server";
import { formatFieldValue } from "@/lib/missions/present";
import { completeness } from "@/lib/passport/completeness";
import { PASSPORT_FIELDS, PASSPORT_SECTIONS, fieldsInSection, stringField } from "@/lib/passport/fields";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.passport.title };
}

export default async function PassportPage() {
  const viewer = await requireOnboardedViewer("/app/passport");
  const [{ m, locale }, fields, documents] = await Promise.all([getI18n(), getPassport(viewer.id), getDocuments()]);
  const c = completeness(fields);
  const required = requiredDocuments(stringField(fields, "employment.status"));

  return (
    <PageContainer>
      <PageHeader title={m.passport.title} description={m.passport.subtitle} />

      <Card>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <CompletenessRing score={c.score} label={m.passport.completeness} />
          <div className="space-y-1">
            <p className="font-semibold">{m.passport.completeness}</p>
            <p className="text-sm text-muted-foreground">
              {c.filled}/{c.total} · {fmt(m.passport.verified, { pct: c.verifiedScore })}
            </p>
            {c.missingCritical.length > 0 && (
              <p className="text-sm text-destructive">
                {fmt(m.passport.missingCritical, { fields: c.missingCritical.map((k) => lookup(m, `fields.${k}`)).join(", ") })}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {PASSPORT_SECTIONS.map((section) => (
            <Card key={section} className="gap-2" data-testid={`section-${section}`}>
              <CardHeader>
                <CardTitle>{lookup(m, `sections.${section}`)}</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y">
                  {fieldsInSection(section).map((key) => {
                    const rec = fields[key];
                    const def = PASSPORT_FIELDS[key];
                    const display = formatFieldValue(key, rec?.value, m, locale);
                    const verifier = "verifiedBy" in def ? def.verifiedBy : undefined;
                    const doc = verifier ? documents.find((d) => d.docType === verifier) : undefined;
                    return (
                      <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5" data-field={key}>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-muted-foreground">{lookup(m, `fields.${key}`)}</p>
                          <p className="font-medium tabular-nums" data-testid={`value-${key}`}>
                            {rec ? display : <span className="text-muted-foreground">{m.passport.empty}</span>}
                          </p>
                          {rec && (
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                              <ProvenanceBadge confidence={rec.confidence} label={lookup(m, `confidence.${rec.confidence}`)} />
                              <span>{lookup(m, `sources.${rec.source}`)}</span>
                              <span aria-hidden>·</span>
                              <time dateTime={rec.as_of}>{formatDate(rec.as_of, locale)}</time>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          {rec && rec.confidence === "self_reported" && doc && (
                            <VerifyWithDocument field={key} documentId={doc.id} docLabel={lookup(m, `docTypes.${doc.docType}`)} fileName={doc.fileName} display={display} />
                          )}
                          <FieldEditor field={key} current={rec?.value} display={display} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="space-y-4">
          <Card id="documentos" className="scroll-mt-20">
            <CardHeader>
              <CardTitle>{m.passport.docsTitle}</CardTitle>
              <CardDescription>{m.passport.docsSubtitle}</CardDescription>
            </CardHeader>
            <CardContent>
              <DocumentsPanel userId={viewer.id} required={required} documents={documents} canUpload={!viewer.isAnonymous} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileDown aria-hidden className="size-4 text-primary" />
                {m.passport.pdfTitle}
              </CardTitle>
              <CardDescription>{m.passport.pdfBody}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline">
                <a href="/api/passport/pdf" data-testid="download-pdf">
                  {m.passport.pdfDownload}
                </a>
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Share2 aria-hidden className="size-4 text-primary" />
                {m.passport.shareTitle}
              </CardTitle>
              <CardDescription>{m.passport.shareBody}</CardDescription>
            </CardHeader>
            <CardContent>
              <StartMissionButton kind="share_passport" label={m.passport.shareStart} variant="outline" goTo />
            </CardContent>
          </Card>
          {viewer.isDemo && (
            <Alert variant="warning">
              <AlertDescription>{m.demo.banner}</AlertDescription>
            </Alert>
          )}
        </div>
      </div>
    </PageContainer>
  );
}
