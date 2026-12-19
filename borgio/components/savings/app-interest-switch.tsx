"use client";

import { useState, useTransition } from "react";
import { setAppInterest } from "@/features/savings/actions";
import { useI18n } from "@/lib/i18n/client";
import { Switch } from "@/components/ui/switch";

export function AppInterestSwitch({ appKey, initial, label }: { appKey: string; initial: boolean; label: string }) {
  const { m } = useI18n();
  const [on, setOn] = useState(initial);
  const [error, setError] = useState(false);
  const [, start] = useTransition();
  const id = `interest-${appKey}`;
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="text-sm font-medium">
        {m.connectedApps.interested}
        <span className="sr-only">: {label}</span>
      </label>
      <Switch
        id={id}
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
      {error && <span role="alert" className="sr-only">{m.common.errorGeneric}</span>}
    </div>
  );
}
