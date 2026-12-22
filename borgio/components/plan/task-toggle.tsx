"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { setPlanTaskDone } from "@/features/plan/actions";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/** A checkbox the size of a thumb. */
export function TaskToggle({ id, done, label }: { id: string; done: boolean; label: string }) {
  const { m } = useI18n();
  const router = useRouter();
  const [optimistic, setOptimistic] = useOptimistic(done);
  const [, start] = useTransition();
  const [error, setError] = useState(false);
  return (
    <span className="shrink-0">
      <button
        type="button"
        role="checkbox"
        aria-checked={optimistic}
        aria-label={label}
        data-testid="plan-toggle"
        className="-m-2.5 flex size-11 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-ring"
        onClick={() =>
          start(async () => {
            setError(false);
            setOptimistic(!optimistic);
            try {
              const r = await setPlanTaskDone({ id, done: !optimistic });
              if (!r.ok) setError(true);
            } catch {
              setError(true);
            }
            router.refresh();
          })
        }
      >
        <span className={cn("flex size-6 items-center justify-center rounded-md border-2", optimistic ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/60 bg-card")}>
          {optimistic && <Check aria-hidden className="size-4" />}
        </span>
      </button>
      {error && (
        <span role="alert" className="block text-xs text-destructive">
          {m.common.errorGeneric}
        </span>
      )}
    </span>
  );
}
