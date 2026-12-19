"use client";

import { useActionState } from "react";
import { MailCheck } from "lucide-react";
import { sendMagicLink, type MagicLinkState } from "@/features/auth/actions";
import { fmt } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({ next }: { next: string }) {
  const { m } = useI18n();
  const [state, action, pending] = useActionState<MagicLinkState, FormData>(sendMagicLink, { status: "idle" });

  if (state.status === "sent") {
    return (
      <p role="status" className="flex items-start gap-2 rounded-lg bg-accent p-4 text-sm" data-testid="magic-link-sent">
        <MailCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
        {fmt(m.auth.checkInbox, { email: state.email })}
      </p>
    );
  }

  const error =
    state.status === "error"
      ? state.code === "invalid_email"
        ? m.auth.invalidEmail
        : state.code === "rate_limited"
          ? m.common.errorRateLimited
          : state.code === "network"
            ? m.common.errorNetwork
            : m.common.errorGeneric
      : null;

  return (
    <form action={action} className="grid gap-3" noValidate>
      <input type="hidden" name="next" value={next} />
      <div className="grid gap-1.5">
        <Label htmlFor="email">{m.auth.emailLabel}</Label>
        <Input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          placeholder={m.auth.emailPlaceholder}
          aria-invalid={state.status === "error" && state.code === "invalid_email"}
          aria-describedby={error ? "email-error" : undefined}
        />
      </div>
      {error && (
        <p id="email-error" role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? m.auth.sending : m.auth.sendLink}
      </Button>
    </form>
  );
}
