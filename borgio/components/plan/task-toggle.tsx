"use client";

import { useOptimistic } from "react";
import { Check } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { useSetTask } from "./use-set-task";

/** A checkbox the size of a thumb. Its text is a <label> for `inputId`, so tapping the text works too. */
export function TaskToggle({ id, inputId, done }: { id: string; inputId: string; done: boolean }) {
  const { m } = useI18n();
  const { error, set } = useSetTask();
  const [optimistic, setOptimistic] = useOptimistic(done);
  return (
    <span className="shrink-0">
      <button
        type="button"
        role="checkbox"
        id={inputId}
        aria-checked={optimistic}
        data-testid="plan-toggle"
        className="-m-2.5 flex size-11 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-ring"
        onClick={() => set(id, optimistic ? "open" : "done", { before: () => setOptimistic(!optimistic) })}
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
