"use client";

import { useState, useTransition } from "react";
import { PlayCircle } from "lucide-react";
import { startDemo } from "@/features/demo/actions";
import { captchaEnabled, useCaptcha } from "@/lib/captcha/use-captcha";
import { useI18n } from "@/lib/i18n/client";
import { createClient } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function DemoButton({
  label,
  variant = "default",
  size = "default",
  className,
}: {
  label?: string;
  variant?: "default" | "outline" | "secondary";
  size?: "default" | "sm" | "lg";
  className?: string;
}) {
  const { m } = useI18n();
  const [pending, start] = useTransition();
  const [error, setError] = useState<"rate_limited" | "captcha" | "failed" | null>(null);
  const { container: captchaRef, getToken } = useCaptcha();
  const withCaptcha = captchaEnabled();

  function onClick() {
    setError(null);
    start(async () => {
      try {
        // Anonymous sign-in happens in the browser so Auth sees the visitor's IP (DECISIONS.md D2).
        const supabase = createClient();
        const { data } = await supabase.auth.getUser();
        if (data.user && !data.user.is_anonymous) await supabase.auth.signOut();
        if (!data.user?.is_anonymous) {
          let captchaToken: string | undefined;
          try {
            captchaToken = await getToken();
          } catch {
            return setError("captcha");
          }
          const { error: signInError } = await supabase.auth.signInAnonymously(captchaToken ? { options: { captchaToken } } : undefined);
          if (signInError) {
            if (signInError.status === 429) return setError("rate_limited");
            if (signInError.code === "captcha_failed" || /captcha/i.test(signInError.message)) return setError("captcha");
            return setError("failed");
          }
        }
        const r = await startDemo({ status: "idle" });
        if (r.status === "error") setError(r.code);
      } catch (err) {
        if (!(err instanceof Error && err.message === "NEXT_REDIRECT")) setError("failed");
      }
    });
  }

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <Button type="button" variant={variant} size={size} disabled={pending} onClick={onClick} data-testid="start-demo">
        <PlayCircle />
        {pending ? m.demo.starting : (label ?? m.demo.start)}
      </Button>
      {withCaptcha && <div ref={captchaRef} />}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error === "rate_limited" ? m.common.errorRateLimited : error === "captcha" ? m.auth.captchaFailed : m.demo.startError}
        </p>
      )}
    </div>
  );
}
