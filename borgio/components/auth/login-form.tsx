"use client";

import { useActionState, useState, useTransition } from "react";
import { MailCheck } from "lucide-react";
import { sendMagicLink, type MagicLinkState } from "@/features/auth/actions";
import { captchaEnabled, useCaptcha } from "@/lib/captcha/use-captcha";
import { fmt } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({ next }: { next: string }) {
  const { m } = useI18n();
  const [state, action, pending] = useActionState<MagicLinkState, FormData>(sendMagicLink, { status: "idle" });
  const [, startTransition] = useTransition();
  const [captchaError, setCaptchaError] = useState(false);
  const { container: captchaRef, getToken } = useCaptcha();
  const withCaptcha = captchaEnabled();

  if (state.status === "sent") {
    return (
      <p role="status" className="flex items-start gap-2 rounded-lg bg-accent p-4 text-sm" data-testid="magic-link-sent">
        <MailCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
        {fmt(m.auth.checkInbox, { email: state.email })}
      </p>
    );
  }

  // With CAPTCHA on, fetch a token first, then submit (DECISIONS.md D28).
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCaptchaError(false);
    const fd = new FormData(e.currentTarget);
    try {
      const token = await getToken();
      if (token) fd.set("captchaToken", token);
    } catch {
      setCaptchaError(true);
      return;
    }
    startTransition(() => action(fd));
  }

  const error = captchaError
    ? m.auth.captchaFailed
    : state.status === "error"
      ? state.code === "invalid_email"
        ? m.auth.invalidEmail
        : state.code === "rate_limited"
          ? m.common.errorRateLimited
          : state.code === "network"
            ? m.common.errorNetwork
            : state.code === "captcha"
              ? m.auth.captchaFailed
              : m.common.errorGeneric
      : null;

  return (
    <form action={withCaptcha ? undefined : action} onSubmit={withCaptcha ? onSubmit : undefined} className="grid gap-3" noValidate>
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
      {withCaptcha && <div ref={captchaRef} />}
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
