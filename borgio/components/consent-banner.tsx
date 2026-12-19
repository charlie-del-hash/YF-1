"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";

const COOKIE = "borgio_consent";

export function readConsent(): "essential" | "all" | null {
  if (typeof document === "undefined") return null;
  const v = document.cookie.split("; ").find((c) => c.startsWith(`${COOKIE}=`))?.split("=")[1];
  return v === "all" || v === "essential" ? v : null;
}

/**
 * Consent for OPTIONAL cookies (DECISIONS.md D11). Borgio sets only
 * essential cookies today, so this renders nothing unless an analytics
 * provider is configured (NEXT_PUBLIC_ANALYTICS_PROVIDER). When it is, the
 * analytics loader must check readConsent() === "all" before loading.
 * Rejecting is one tap, exactly like accepting.
 */
export function ConsentBanner() {
  const { m } = useI18n();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setShow(Boolean(process.env.NEXT_PUBLIC_ANALYTICS_PROVIDER) && readConsent() === null), 0);
    return () => window.clearTimeout(id);
  }, []);
  if (!show) return null;
  const choose = (v: "essential" | "all") => {
    document.cookie = `${COOKIE}=${v}; path=/; max-age=${60 * 60 * 24 * 180}; samesite=lax`;
    setShow(false);
  };
  return (
    <div role="dialog" aria-label={m.consent.title} className="fixed inset-x-3 bottom-20 z-50 mx-auto max-w-lg rounded-xl border bg-card p-4 shadow-lg lg:bottom-4">
      <p className="mb-3 text-sm">{m.consent.body}</p>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" className="flex-1" onClick={() => choose("essential")}>{m.consent.reject}</Button>
        <Button size="sm" className="flex-1" onClick={() => choose("all")}>{m.consent.accept}</Button>
      </div>
    </div>
  );
}
