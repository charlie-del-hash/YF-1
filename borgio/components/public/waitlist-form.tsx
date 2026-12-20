"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Status = "idle" | "sending" | "done" | "invalid" | "rate_limited" | "error";

export function WaitlistForm({ source }: { source: string }) {
  const { m, locale } = useI18n();
  const [status, setStatus] = useState<Status>("idle");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setStatus("sending");
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), website: form.get("website") ?? "", locale, source }),
      });
      if (res.ok) setStatus("done");
      else if (res.status === 429) setStatus("rate_limited");
      else if (res.status === 400) setStatus("invalid");
      else setStatus("error");
    } catch {
      setStatus("error");
    }
  }

  if (status === "done") {
    return (
      <p role="status" className="flex items-center gap-2 font-medium text-success">
        <CheckCircle2 className="size-5" /> {m.waitlist.done}
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
      <div className="grid flex-1 gap-1.5">
        <Label htmlFor={`wl-${source}`}>{m.auth.emailLabel}</Label>
        <Input id={`wl-${source}`} name="email" type="email" required autoComplete="email" placeholder={m.auth.emailPlaceholder} />
      </div>
      {/* Honeypot, hidden from people and from assistive tech. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      <Button type="submit" disabled={status === "sending"}>
        {status === "sending" ? m.common.saving : m.waitlist.join}
      </Button>
      <p role="alert" className="text-sm text-destructive sm:basis-full">
        {status === "invalid" && m.auth.invalidEmail}
        {status === "rate_limited" && m.common.errorRateLimited}
        {status === "error" && m.common.errorGeneric}
      </p>
    </form>
  );
}
