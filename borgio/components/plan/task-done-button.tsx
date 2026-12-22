"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { setPlanTaskDone } from "@/features/plan/actions";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";

/** For the next step on home, when only the person knows whether it's done. */
export function TaskDoneButton({ id, variant }: { id: string; variant: "default" | "outline" }) {
  const { m } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  return (
    <div className="space-y-1">
      <Button
        variant={variant}
        disabled={pending}
        data-testid="next-task-done"
        onClick={() =>
          start(async () => {
            setError(false);
            try {
              const r = await setPlanTaskDone({ id, done: true });
              if (!r.ok) setError(true);
            } catch {
              setError(true);
            }
            router.refresh();
          })
        }
      >
        <Check />
        {pending ? m.common.saving : m.nextStep.taskDone}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {m.common.errorGeneric}
        </p>
      )}
    </div>
  );
}
