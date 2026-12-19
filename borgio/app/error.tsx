"use client";

import { useEffect } from "react";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { m } = useI18n();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main id="main" className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">{m.errors.errorTitle}</h1>
      <p className="text-muted-foreground">{m.errors.errorBody}</p>
      <Button onClick={reset}>{m.common.retry}</Button>
    </main>
  );
}
