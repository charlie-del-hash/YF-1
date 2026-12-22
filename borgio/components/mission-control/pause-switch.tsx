"use client";

import { useOptimistic, useState, useTransition } from "react";
import { PauseCircle, PlayCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { setPausedAction } from "@/features/missions/actions";
import { useI18n } from "@/lib/i18n/client";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

/** The kill switch, one line tall while agents run. Paused, it explains itself. */
export function PauseSwitch({ paused, permissionsLink = false }: { paused: boolean; permissionsLink?: boolean }) {
  const { m } = useI18n();
  const router = useRouter();
  const [optimistic, setOptimistic] = useOptimistic(paused);
  const [, start] = useTransition();
  const [error, setError] = useState(false);
  return (
    <div
      className={cn("space-y-1 rounded-xl border px-4 py-3", optimistic ? "border-destructive/40 bg-destructive/5" : "bg-card")}
      data-testid="pause-panel"
      data-paused={optimistic}
    >
      <div className="flex items-center gap-3">
        {optimistic ? (
          <PauseCircle aria-hidden className="size-5 shrink-0 text-destructive" />
        ) : (
          <PlayCircle aria-hidden className="size-5 shrink-0 text-success" />
        )}
        <label htmlFor="pause-all" className="flex-1 text-sm font-medium">
          {m.missionControl.pauseTitle}
        </label>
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
      {optimistic && <p className="text-sm text-muted-foreground">{m.missionControl.pauseOn}</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {m.common.errorGeneric}
        </p>
      )}
      {permissionsLink && (
        <Link href="/app/settings#agentes" className="inline-block py-1 text-sm font-medium text-primary underline-offset-4 hover:underline">
          {m.missionControl.permissionsLink}
        </Link>
      )}
    </div>
  );
}
