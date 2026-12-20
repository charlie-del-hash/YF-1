"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { tickAction } from "@/features/missions/actions";

/**
 * Drives running missions forward while the app is open (there is no
 * background scheduler in v1). One step per tick, about a second apart, so
 * people can watch the agents work. Stops when nothing is running, when the
 * tab is hidden, or when agents are paused.
 */
export function MissionTicker({ active, paused }: { active: boolean; paused: boolean }) {
  const router = useRouter();
  const busy = useRef(false);

  useEffect(() => {
    if (!active || paused) return;
    let cancelled = false;
    const id = window.setInterval(async () => {
      if (busy.current || document.hidden || cancelled) return;
      busy.current = true;
      try {
        const r = await tickAction();
        if (r.ok && r.advanced > 0) router.refresh();
        if (r.ok && (r.active === 0 || r.paused)) router.refresh();
      } catch {
        // Offline or the server is restarting: the next interval tries again.
      } finally {
        busy.current = false;
      }
    }, 1100);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [active, paused, router]);

  return null;
}
