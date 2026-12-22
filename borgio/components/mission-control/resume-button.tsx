"use client";

import { useState, useTransition } from "react";
import { Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { setPausedAction } from "@/features/missions/actions";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";

export function ResumeButton() {
  const { m } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  return (
    <div className="space-y-1">
      <Button
        disabled={pending}
        data-testid="resume-agents"
        onClick={() =>
          start(async () => {
            setError(false);
            try {
              const r = await setPausedAction(false);
              if (!r.ok) setError(true);
            } catch {
              setError(true);
            }
            router.refresh();
          })
        }
      >
        <Play />
        {m.nextStep.resumeCta}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {m.common.errorGeneric}
        </p>
      )}
    </div>
  );
}
