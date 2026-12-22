"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setPlanTask } from "@/features/plan/actions";

type State = Parameters<typeof setPlanTask>[0]["state"];

/** Changes a plan task and refreshes the page. `before` runs inside the transition, for an optimistic update. */
export function useSetTask() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  const set = (id: string, state: State, opts: { before?: () => void; onOk?: () => void } = {}) => {
    setError(false); // outside the transition, so an old error goes as soon as they try again
    start(async () => {
      opts.before?.();
      const r = await setPlanTask({ id, state }).catch(() => ({ ok: false as const }));
      if (r.ok) opts.onOk?.();
      else setError(true);
      router.refresh();
    });
  };
  return { pending, error, set };
}
