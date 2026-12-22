import type { Metadata } from "next";
import { ChevronRight, FileDown } from "lucide-react";
import { StartMissionButton } from "@/components/missions/start-mission-button";
import { PageContainer, PageHeader } from "@/components/page-header";
import { CompletenessRing } from "@/components/passport/completeness-ring";
import { DocumentsPanel } from "@/components/passport/documents-panel";
import { FieldEditor, VerifyWithDocument } from "@/components/passport/field-editor";
import { ProvenanceBadge } from "@/components/passport/provenance-badge";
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
import { PASSPORT_FIELDS, PASSPORT_SECTIONS, appliesTo, fieldsInSection, stringField, type PassportFieldKey, type PassportSection } from "@/lib/passport/fields";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n();
  return { title: m.passport.title };
}

/**
 * What a mortgage still needs comes first, then the documents, then the data
 * there is. Empty optional fields stay folded away (DECISIONS.md D38).
 */
export default async function PassportPage() {
  const viewer = await requireOnboardedViewer("/app/passport");
  const [{ m, locale }, fields, documents] = await Promise.all([getI18n(), getPassport(viewer.id), getDocuments()]);
  const c = completeness(fields);
  // Someone who isn't buying has nothing missing for a mortgage.
  const missing = stringField(fields, "goals.home_intent") === "none" ? [] : c.missingCritical;
  const required = requiredDocuments(stringField(fields, "employment.status"));
  const missingDocs = required.filter((t) => !documents.some((d) => d.docType === t));
  const filled = (section: PassportSection) => fieldsInSection(section).filter((k) => fields[k] !== undefined);
  // Fields listed at the top as missing aren't offered again below.
  const empty = (section: PassportSection) => fieldsInSection(section).filter((k) => fields[k] === undefined && !missing.includes(k) && appliesTo(k, fields));
  const started = PASSPORT_SECTIONS.filter((x) => filled(x).length > 0);
  const untouched = PASSPORT_SECTIONS.filter((x) => filled(x).length === 0 && empty(x).length > 0);

  const addRow = (key: PassportFieldKey) => (
    <li key={key} className="flex items-center justify-between gap-3 py-1.5" data-field={key}>
      <span className="text-sm">{lookup(m, `fields.${key}`)}</span>
      <FieldEditor field={key} display="" />
    </li>
  );

  const documentsCard = (
    <Card id="documentos" key="documents" className="scroll-mt-20 gap-2 lg:col-start-2 lg:row-start-1 lg:row-end-3">
      <CardHeader>
        <CardTitle>{missingDocs.length === 0 ? m.passport.docsTitle : missingDocs.length === 1 ? m.passport.docsTitleMissingOne : fmt(m.passport.docsTitleMissing, { count: missingDocs.length })}</CardTitle>
        <CardDescription>{m.passport.docsSubtitle}</CardDescription>
      </CardHeader>
      <CardContent>
        <DocumentsPanel userId={viewer.id} required={required} documents={documents} canUpload={!viewer.isAnonymous} />
      </CardContent>
    </Card>
  );

  const dataCards = (
    <div key="data" className={cn("space-y-4 lg:col-start-1 lg:row-end-4", missing.length > 0 ? "lg:row-start-2" : "lg:row-start-1")}>
      {started.map((section) => (
        <Card key={section} id={`datos-${section}`} className="scroll-mt-20 gap-1" data-testid={`section-${section}`}>
          <CardHeader>
            <CardTitle>{lookup(m, `sections.${section}`)}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {filled(section).map((key) => {
                const rec = fields[key]!;
                const def = PASSPORT_FIELDS[key];
                const display = formatFieldValue(key, rec.value, m, locale);
                const verifier = "verifiedBy" in def ? def.verifiedBy : undefined;
                const doc = verifier ? documents.find((d) => d.docType === verifier) : undefined;
                const unverified = rec.confidence === "self_reported" && verifier !== undefined;
                return (
                  <li key={key} className="py-2" data-field={key}>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <p className="text-sm text-muted-foreground">{lookup(m, `fields.${key}`)}</p>
                      <p className="ml-auto text-right font-medium tabular-nums" data-testid={`value-${key}`}>
                        {display}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <ProvenanceBadge confidence={rec.confidence} label={lookup(m, `confidence.${rec.confidence}`)} />
                        {/* The badge already says where most data came from. A sample "verified by the bank" has to say it's a sample. */}
                        {(rec.source === "agent" || (rec.source === "demo" && rec.confidence !== "self_reported")) && (
                          <>
                            <span>{lookup(m, `sources.${rec.source}`)}</span>
                            <span aria-hidden>·</span>
                          </>
                        )}
                        <time dateTime={rec.as_of}>{formatDate(rec.as_of, locale)}</time>
                      </div>
                      <FieldEditor field={key} current={rec.value} display={display} />
                    </div>
                    {unverified &&
                      (doc ? (
                        <VerifyWithDocument field={key} documentId={doc.id} docLabel={lookup(m, `docTypes.${doc.docType}`)} fileName={doc.fileName} display={display} />
                      ) : (
                        !viewer.isAnonymous &&
                        required.includes(verifier) && (
                          <a href="#documentos" className="inline-block text-xs text-primary underline-offset-4 hover:underline">
                            {fmt(m.passport.canVerify, { doc: lookup(m, `docTypes.${verifier}`) })}
                          </a>
                        )
                      ))}
                  </li>
                );
              })}
            </ul>
            {empty(section).length > 0 && <AddMore label={fmt(m.passport.addMore, { count: empty(section).length })}>{empty(section).map(addRow)}</AddMore>}
          </CardContent>
        </Card>
      ))}
      {untouched.length > 0 && (
        <Card className="gap-1" data-testid="passport-optional">
          <CardHeader>
            <CardTitle>{m.passport.optionalTitle}</CardTitle>
            <CardDescription>{m.passport.optionalBody}</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {untouched.map((section) => (
              <AddMore key={section} label={`${lookup(m, `sections.${section}`)} (${empty(section).length})`}>
                {empty(section).map(addRow)}
              </AddMore>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );

  return (
    <PageContainer>
      <PageHeader title={m.passport.title} description={m.passport.subtitle} />

      <div className="flex items-center gap-4">
        <CompletenessRing score={c.score} label={m.passport.completeness} />
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{m.passport.completeness}</span>
          <br />
          {fmt(m.passport.verified, { pct: c.verifiedScore })}
        </p>
      </div>

      {/* Written in reading order for a phone. On a wide screen, documents and summary sit beside the data. */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:grid-rows-[auto_auto_1fr] lg:items-start">
        {missing.length > 0 && (
          <Card className="gap-2 lg:col-start-1 lg:row-start-1 border-primary/30 bg-accent" data-testid="passport-missing">
            <CardHeader>
              <CardTitle>{m.passport.missingTitle}</CardTitle>
              <CardDescription>{m.passport.missingBody}</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-primary/15">{missing.map(addRow)}</ul>
            </CardContent>
          </Card>
        )}
        {/* Demo visitors can't upload, so their data comes first. */}
        {viewer.isAnonymous ? [dataCards, documentsCard] : [documentsCard, dataCards]}
        <Card className="lg:col-start-2 lg:row-start-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileDown aria-hidden className="size-4 text-primary" />
              {m.passport.pdfTitle}
            </CardTitle>
            <CardDescription>{m.passport.shareBody}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <a href="/api/passport/pdf" data-testid="download-pdf">
                {m.passport.pdfDownload}
              </a>
            </Button>
            <StartMissionButton kind="share_passport" label={m.passport.shareStart} variant="outline" goTo />
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}

/** Optional fields, one tap away. Native, so it works without JavaScript and with a keyboard. */
function AddMore({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="group py-1">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 py-1.5 text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
        {label}
      </summary>
      <ul className="divide-y pl-5">{children}</ul>
    </details>
  );
}
