"use client";

import { useOptimistic, useState, useTransition } from "react";
import { PauseCircle, PlayCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { setPausedAction } from "@/features/missions/actions";
import { useI18n } from "@/lib/i18n/client";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export function PauseSwitch({ paused }: { paused: boolean }) {
  const { m } = useI18n();
  const router = useRouter();
  const [optimistic, setOptimistic] = useOptimistic(paused);
  const [, start] = useTransition();
  const [error, setError] = useState(false);
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border p-4",
        optimistic ? "border-destructive/40 bg-destructive/5" : "bg-card",
      )}
      data-testid="pause-panel"
      data-paused={optimistic}
    >
      {optimistic ? (
        <PauseCircle aria-hidden className="mt-0.5 size-5 shrink-0 text-destructive" />
      ) : (
        <PlayCircle aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
      )}
      <div className="flex-1 space-y-0.5">
        <label htmlFor="pause-all" className="font-medium">
          {m.missionControl.pauseTitle}
        </label>
        <p className="text-sm text-muted-foreground">{optimistic ? m.missionControl.pauseOn : m.missionControl.pauseOff}</p>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {m.common.errorGeneric}
          </p>
        )}
      </div>
      <Switch
        id="pause-all"
        checked={optimistic}
        data-testid="pause-all"
        onCheckedChange={(next) =>
          start(async () => {
            setError(false);
            setOptimistic(next);
            try {
              const r = await setPausedAction(next);
              if (!r.ok) setError(true);
            } catch {
              setError(true);
            }
            router.refresh();
          })
        }
      />
    </div>
  );
}
