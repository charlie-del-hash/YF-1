"use client";

import { useState, useTransition } from "react";
import { setAppInterest } from "@/features/savings/actions";
import { fmt } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { Switch } from "@/components/ui/switch";

export function AppInterestSwitch({ appKey, initial, name }: { appKey: string; initial: boolean; name: string }) {
  const { m } = useI18n();
  const [on, setOn] = useState(initial);
  const [error, setError] = useState(false);
  const [, start] = useTransition();
  const id = `interest-${appKey}`;
  return (
    <>
      <div className="flex min-h-9 items-center justify-between gap-3">
        <label htmlFor={id} className="font-medium">
          {name}
        </label>
      <Switch
        id={id}
        aria-label={fmt(m.connectedApps.interested, { name })}
        checked={on}
        onCheckedChange={(next) => {
          setOn(next);
          setError(false);
          start(async () => {
            const r = await setAppInterest({ appKey, interested: next }).catch(() => ({ ok: false }));
            if (!r.ok) {
              setOn(!next);
              setError(true);
            }
          });
        }}
      />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {m.connectedApps.saveError}
        </p>
      )}
    </>
  );
}
