"use client";

import { useRef, useState, useTransition } from "react";
import { CheckCircle2, Circle, ExternalLink, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { deleteDocument, registerDocument } from "@/features/passport/actions";
import { fmt, lookup } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { formatDate } from "@/lib/i18n/format";
import type { DocType } from "@/lib/passport/fields";
import { ALLOWED_DOCUMENT_MIME, MAX_DOCUMENT_BYTES, type AllowedDocumentMime } from "@/lib/schemas/documents";
import { createClient } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/button";

type Doc = { id: string; docType: DocType; fileName: string; createdAt: string };
const ALLOWED: readonly string[] = ALLOWED_DOCUMENT_MIME;
const MAX = MAX_DOCUMENT_BYTES;

function UploadButton({ userId, docType }: { userId: string; docType: DocType }) {
  const { m } = useI18n();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFile(file: File) {
    setError(null);
    if (!ALLOWED.includes(file.type)) return setError(m.passport.uploadType);
    if (file.size > MAX) return setError(m.passport.uploadTooBig);
    setBusy(true);
    try {
      const safeName = file.name.normalize("NFKD").replace(/[^\w.-]+/g, "_").slice(-80) || "documento";
      const path = `${userId}/${crypto.randomUUID()}-${safeName}`;
      const { error: upErr } = await createClient().storage.from("documents").upload(path, file, { contentType: file.type, upsert: false });
      if (upErr) throw upErr;
      const r = await registerDocument({ docType, storagePath: path, fileName: file.name.slice(0, 200), mimeType: file.type as AllowedDocumentMime, sizeBytes: file.size });
      if (!r.ok) throw new Error(r.error);
      router.refresh();
    } catch {
      setError(m.passport.uploadError);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <input
        ref={input}
        type="file"
        accept={ALLOWED.join(",")}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid={`file-${docType}`}
        onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
      />
      <Button size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()} aria-label={`${m.passport.upload}: ${lookup(m, `docTypes.${docType}`)}`}>
        <Upload />
        {busy ? m.passport.uploading : m.passport.upload}
      </Button>
      {error && <p role="alert" className="text-right text-xs text-destructive">{error}</p>}
    </div>
  );
}

function DeleteButton({ id }: { id: string }) {
  const { m } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      aria-label={m.passport.deleteDoc}
      onClick={() => {
        if (!window.confirm(m.passport.deleteConfirm)) return;
        start(async () => {
          await deleteDocument(id);
          router.refresh();
        });
      }}
    >
      <Trash2 />
    </Button>
  );
}

export function DocumentsPanel({
  userId,
  required,
  documents,
  canUpload,
}: {
  userId: string;
  required: DocType[];
  documents: Doc[];
  /** False for demo (anonymous) sessions, which can't upload (DECISIONS.md D27). */
  canUpload: boolean;
}) {
  const { m, locale } = useI18n();
  const others = documents.filter((d) => !required.includes(d.docType));
  const row = (d: Doc) => (
    <li key={d.id} className="flex items-center gap-2 pl-7 text-sm">
      <span className="min-w-0 flex-1 truncate" title={d.fileName}>{d.fileName}</span>
      <span className="hidden text-xs text-muted-foreground sm:inline">{fmt(m.passport.docUploaded, { date: formatDate(d.createdAt, locale) })}</span>
      <Button asChild size="sm" variant="ghost">
        <a href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer">
          <ExternalLink />
          <span className="sr-only sm:not-sr-only">{m.passport.view}</span>
        </a>
      </Button>
      <DeleteButton id={d.id} />
    </li>
  );
  return (
    <div className="space-y-4" data-testid="documents-panel">
      {!canUpload && (
        <p className="rounded-lg bg-warning-soft p-3 text-sm" data-testid="upload-demo-notice">
          {m.passport.uploadDemoNotice}{" "}
          <a href="/login" className="font-medium underline underline-offset-4">
            {m.passport.createAccount}
          </a>
        </p>
      )}
      <ul className="divide-y">
        {required.map((t) => {
          const mine = documents.filter((d) => d.docType === t);
          return (
            <li key={t} className="space-y-1 py-2" data-doc={t} data-has={mine.length > 0}>
              <div className="flex items-center gap-2">
                {mine.length ? <CheckCircle2 aria-hidden className="size-5 text-success" /> : <Circle aria-hidden className="size-5 text-muted-foreground" />}
                <span className="flex-1 font-medium">{lookup(m, `docTypes.${t}`)}</span>
                {!mine.length && <span className="text-xs text-muted-foreground">{m.passport.docMissing}</span>}
                {canUpload && <UploadButton userId={userId} docType={t} />}
              </div>
              {mine.length > 0 && <ul className="space-y-1">{mine.map(row)}</ul>}
            </li>
          );
        })}
      </ul>
      {others.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">{m.passport.otherDocs}</h3>
          <ul className="space-y-1">{others.map(row)}</ul>
        </div>
      )}
    </div>
  );
}
