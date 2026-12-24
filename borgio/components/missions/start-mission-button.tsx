"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { startMissionAction } from "@/features/missions/actions";
import type { MissionKind } from "@/lib/agents/types";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";

export function StartMissionButton({
  kind,
  inputs,
  label,
  variant = "default",
  size = "default",
  goTo,
}: {
  kind: MissionKind;
  inputs?: Record<string, unknown>;
  label: string;
  variant?: "default" | "outline" | "secondary";
  size?: "default" | "sm";
  /** Navigate to the mission detail page after starting. */
  goTo?: boolean;
}) {
  const { m } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  return (
    <div className="space-y-1">
      <Button
        variant={variant}
        size={size}
        disabled={pending}
        data-testid={`start-${kind}`}
        onClick={() =>
          start(async () => {
            setError(false);
            try {
              const r = await startMissionAction({ kind, inputs, source: "mission_control" });
              if (!r.ok) return setError(true);
              if (goTo) router.push(`/app/missions/${r.missionId}`);
              else router.refresh();
            } catch {
              setError(true);
            }
          })
        }
      >
        {pending ? m.missionUi.starting : label}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {m.missionUi.startError}
        </p>
      )}
    </div>
  );
}
