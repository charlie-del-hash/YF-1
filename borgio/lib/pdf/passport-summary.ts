import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { fmt, getMessages, lookup } from "@/lib/i18n";
import { formatDate } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/types";
import { formatFieldValue } from "@/lib/missions/present";
import { completeness } from "@/lib/passport/completeness";
import { PASSPORT_SECTIONS, fieldsInSection, type DocType, type PassportFields } from "@/lib/passport/fields";

/** WinAnsi (the standard PDF fonts) covers €, accents and ñ; drop anything else. */
const safe = (s: string) => s.replace(/[^\u0020-\u00ff€–—’“”«»…•]/g, "").replace(/\u202f|\u00a0/g, " ");

export async function passportSummaryPdf(opts: {
  name: string;
  fields: PassportFields;
  documents: { docType: DocType; fileName: string; createdAt: string }[];
  locale: Locale;
  isDemo: boolean;
}): Promise<Uint8Array> {
  const m = getMessages(opts.locale);
  const doc = await PDFDocument.create();
  doc.setTitle(`${m.pdf.title} — ${opts.name}`);
  doc.setProducer("Borgio");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.12, 0.18, 0.2);
  const muted = rgb(0.4, 0.45, 0.47);
  const green = rgb(0.12, 0.42, 0.36);

  let page: PDFPage = doc.addPage([595, 842]);
  let y = 800;
  const newPageIfNeeded = (needed = 30) => {
    if (y < 60 + needed) {
      page = doc.addPage([595, 842]);
      y = 800;
    }
  };
  const text = (s: string, x: number, size: number, f: PDFFont = font, color = ink) => page.drawText(safe(s), { x, y, size, font: f, color });

  if (opts.isDemo) {
    page.drawRectangle({ x: 0, y: 818, width: 595, height: 24, color: rgb(0.55, 0.3, 0.1) });
    page.drawText(safe(m.pdf.demo), { x: 40, y: 826, size: 10, font: bold, color: rgb(1, 1, 1) });
  }
  text(m.pdf.title, 40, 22, bold, green);
  y -= 26;
  text(opts.name, 40, 14, bold);
  y -= 18;
  const c = completeness(opts.fields);
  text(`${fmt(m.pdf.generated, { date: formatDate(new Date(), opts.locale) })} · ${fmt(m.pdf.completeness, { score: c.score, verified: c.verifiedScore })}`, 40, 9, font, muted);
  y -= 26;

  for (const section of PASSPORT_SECTIONS) {
    const keys = fieldsInSection(section).filter((k) => opts.fields[k]);
    if (!keys.length) continue;
    newPageIfNeeded(40);
    text(lookup(m, `sections.${section}`), 40, 12, bold, green);
    y -= 16;
    for (const k of keys) {
      newPageIfNeeded();
      const rec = opts.fields[k]!;
      text(lookup(m, `fields.${k}`), 48, 9.5);
      text(formatFieldValue(k, rec.value, m, opts.locale), 270, 9.5, bold);
      text(`${lookup(m, `confidence.${rec.confidence}`)} · ${formatDate(rec.as_of, opts.locale)}`, 400, 8, font, muted);
      y -= 14;
    }
    y -= 8;
  }

  newPageIfNeeded(40);
  text(m.pdf.documents, 40, 12, bold, green);
  y -= 16;
  if (!opts.documents.length) {
    text(m.pdf.noDocuments, 48, 9.5, font, muted);
    y -= 14;
  }
  for (const d of opts.documents) {
    newPageIfNeeded();
    text(`${lookup(m, `docTypes.${d.docType}`)} — ${d.fileName}`, 48, 9.5);
    y -= 14;
  }

  y = 40;
  for (const p of doc.getPages()) {
    p.drawText(safe(m.pdf.disclaimer), { x: 40, y: 30, size: 7, font, color: muted, maxWidth: 515, lineHeight: 9 });
  }
  return doc.save();
}
