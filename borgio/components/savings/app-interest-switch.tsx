"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setAppInterest } from "@/features/savings/actions";
import { fmt } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { Switch } from "@/components/ui/switch";

/** Says "interested" in full next to the switch: a green one on its own would look like a connection. */
export function AppInterestSwitch({ appKey, initial, name }: { appKey: string; initial: boolean; name: string }) {
  const { m } = useI18n();
  const router = useRouter();
  const [on, show] = useOptimistic(initial);
  const [error, setError] = useState(false);
  const [saving, start] = useTransition();
  const id = `interest-${appKey}`;
  return (
    <>
      <div className="flex min-h-9 items-center justify-between gap-3">
        <p className="font-medium">{name}</p>
        <div className="flex shrink-0 items-center gap-2">
          <label htmlFor={id} className="text-sm text-muted-foreground">
            {m.connectedApps.interested}
          </label>
          <Switch
            id={id}
            aria-label={fmt(m.connectedApps.interestedIn, { name })}
            aria-busy={saving}
            checked={on}
            onCheckedChange={(next) => {
              if (saving) return;
              setError(false);
              start(async () => {
                show(next);
                const r = await setAppInterest({ appKey, interested: next }).catch(() => ({ ok: false }));
                start(() => {
                  if (!r.ok) setError(true);
                  router.refresh();
                });
              });
            }}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {m.common.saveUnsure}
        </p>
      )}
    </>
  );
}
