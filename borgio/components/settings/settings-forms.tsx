"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { deleteAccount, updateDisplayName } from "@/features/account/actions";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function NameForm({ initial }: { initial: string }) {
  const { m } = useI18n();
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");
  const [pending, start] = useTransition();
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const name = String(new FormData(e.currentTarget).get("name") ?? "");
        start(async () => {
          const r = await updateDisplayName(name).catch(() => ({ ok: false }));
          setStatus(r.ok ? "saved" : "error");
          router.refresh();
        });
      }}
    >
      <div className="grid flex-1 gap-1.5">
        <Label htmlFor="display-name">{m.settings.nameLabel}</Label>
        <Input id="display-name" name="name" defaultValue={initial} maxLength={80} required />
      </div>
      <Button type="submit" disabled={pending}>{pending ? m.common.saving : m.common.save}</Button>
      <span role="status" className="sr-only">{status === "saved" ? m.settings.saved : status === "error" ? m.common.errorGeneric : ""}</span>
    </form>
  );
}

export function DeleteAccountForm() {
  const { m } = useI18n();
  const [value, setValue] = useState("");
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();
  const ok = value.trim().toUpperCase() === m.settings.deleteWord;
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        setError(false);
        start(async () => {
          try {
            const r = await deleteAccount(value);
            if (r && !r.ok) setError(true);
          } catch (err) {
            // redirect() throws a control-flow error on success; anything else is a failure.
            if (!(err instanceof Error && err.message === "NEXT_REDIRECT")) setError(true);
          }
        });
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="delete-confirm">{m.settings.deleteConfirmLabel}</Label>
        <Input id="delete-confirm" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" data-testid="delete-confirm" />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{m.settings.deleteError}</p>}
      <Button type="submit" variant="destructive" disabled={!ok || pending} data-testid="delete-account">
        <Trash2 />
        {pending ? m.settings.deleting : m.settings.deleteButton}
      </Button>
    </form>
  );
}
