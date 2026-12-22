"use client";

import { useI18n } from "@/lib/i18n/client";
import { useSetTask } from "./use-set-task";

/** "Not for me", or bringing back a task that was skipped. */
export function TaskSkip({ id, text, skipped }: { id: string; text: string; skipped: boolean }) {
  const { m } = useI18n();
  const { pending, error, set } = useSetTask();
  const label = skipped ? m.planView.unskip : m.planView.skip;
  return (
    <>
      <button
        type="button"
        disabled={pending}
        aria-label={`${label}: ${text}`}
        data-testid={skipped ? "plan-unskip" : "plan-skip"}
        className="py-1 text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:opacity-60"
        onClick={() => set(id, skipped ? "open" : "skipped")}
      >
        {label}
      </button>
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {m.common.errorGeneric}
        </span>
      )}
    </>
  );
}
