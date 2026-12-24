"use client";

import { useState, useTransition } from "react";
import { BadgeCheck, Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { updatePassportField, verifyFieldWithDocument } from "@/features/passport/actions";
import { fmt, lookup } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { parseEuroAnswer } from "@/lib/i18n/parse";
import { PASSPORT_FIELDS, type FieldValue, type PassportFieldKey } from "@/lib/passport/fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * After adding a field its row moves, and the button that had focus is gone.
 * In the list of what a mortgage still needs, go on to the next one;
 * otherwise follow the field to its section.
 */
function focusAfterAdding(field: PassportFieldKey, fromMissing: boolean, tries = 40) {
  const moved = document.querySelector<HTMLElement>(`[data-testid="edit-${field}"][data-filled="true"]`);
  if (!moved) {
    if (tries > 0) window.setTimeout(() => focusAfterAdding(field, fromMissing, tries - 1), 50);
    return;
  }
  const next = fromMissing ? document.querySelector<HTMLElement>(`${MISSING} [data-filled="false"]`) : null;
  (next ?? moved).focus();
}
const MISSING = '[data-testid="passport-missing"]';

export function FieldEditor({ field, current, display, describedBy }: { field: PassportFieldKey; current?: FieldValue; display: string; describedBy?: string }) {
  const { m } = useI18n();
  const router = useRouter();
  const def = PASSPORT_FIELDS[field];
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();
  const label = lookup(m, `fields.${field}`);
  const id = `edit-${field.replace(".", "-")}`;

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const raw = new FormData(e.currentTarget).get("value");
    let value: unknown = raw;
    if (def.type === "money") value = parseEuroAnswer(String(raw ?? ""));
    else if (def.type === "integer") value = Number(String(raw ?? "").trim());
    else if (def.type === "boolean") value = raw === "true";
    if (value === null || (typeof value === "number" && !Number.isFinite(value))) return setError(true);
    setError(false);
    start(async () => {
      try {
        const r = await updatePassportField({ key: field, value });
        if (!r.ok) return setError(true);
        const fromMissing = document.querySelector(`${MISSING} [data-testid="edit-${field}"]`) !== null;
        setOpen(false);
        router.refresh();
        if (current === undefined) focusAfterAdding(field, fromMissing);
      } catch {
        setError(true);
      }
    });
  }

  const defaultText = current === undefined ? "" : def.type === "money" ? display.replace(/\s?€/, "") : String(current);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={`${current === undefined ? m.passport.add : m.common.edit}: ${label}`} aria-describedby={describedBy} data-testid={`edit-${field}`} data-filled={current !== undefined}>
          {current === undefined ? <Plus /> : <Pencil />}
          {current === undefined ? m.passport.add : m.common.edit}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={m.common.close}>
        <DialogHeader>
          <DialogTitle>{fmt(m.passport.editTitle, { field: label })}</DialogTitle>
          <DialogDescription>{m.passport.editHint}</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor={id}>{label}</Label>
            {def.type === "enum" ? (
              <select id={id} name="value" defaultValue={typeof current === "string" ? current : ""} required className="h-10 rounded-md border border-input bg-card px-3 text-base md:text-sm">
                <option value="" disabled>—</option>
                {def.options.map((o) => (
                  <option key={o} value={o}>{lookup(m, `options.${o}`)}</option>
                ))}
              </select>
            ) : def.type === "boolean" ? (
              <select id={id} name="value" defaultValue={current === undefined ? "" : String(current)} required className="h-10 rounded-md border border-input bg-card px-3 text-base md:text-sm">
                <option value="" disabled>—</option>
                <option value="true">{m.common.yes}</option>
                <option value="false">{m.common.no}</option>
              </select>
            ) : (
              <Input id={id} name="value" defaultValue={defaultText} inputMode={def.type === "money" ? "decimal" : "numeric"} required autoFocus aria-invalid={error} />
            )}
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">{m.passport.editError}</p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>{m.common.cancel}</Button>
            <Button type="submit" disabled={pending}>{pending ? m.common.saving : m.common.save}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function VerifyWithDocument({ field, documentId, docLabel, fileName, display }: { field: PassportFieldKey; documentId: string; docLabel: string; fileName: string; display: string }) {
  const { m } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();
  const label = lookup(m, `fields.${field}`);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" data-testid={`verify-${field}`}>
          <BadgeCheck />
          {m.passport.verifyWithDoc}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={m.common.close}>
        <DialogHeader>
          <DialogTitle>{fmt(m.passport.verifyTitle, { field: label, doc: docLabel })}</DialogTitle>
          <DialogDescription>{fmt(m.passport.verifyBody, { value: display, file: fileName })}</DialogDescription>
        </DialogHeader>
        <a href={`/api/documents/${documentId}`} target="_blank" rel="noreferrer" className="text-sm font-medium text-primary underline underline-offset-4">
          {fmt(m.passport.openFile, { file: fileName })}
        </a>
        {error && <p role="alert" className="text-sm text-destructive">{m.passport.verifyError}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>{m.common.cancel}</Button>
          <Button
            disabled={pending}
            onClick={() =>
              start(async () => {
                try {
                  const r = await verifyFieldWithDocument({ field, documentId });
                  if (!r.ok) return setError(true);
                  setOpen(false);
                  router.refresh();
                } catch {
                  setError(true);
                }
              })
            }
          >
            {pending ? m.common.saving : m.passport.verifyConfirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
