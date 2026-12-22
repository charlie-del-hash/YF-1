"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { runPlanAction } from "@/features/plan/actions";

/**
 * Lets the agents do what's due in the plan when someone opens a screen that
 * shows it, so nobody waits for the daily cron. Once per visit: what's still
 * waiting for the user is tried again next time.
 */
export function PlanRunner({ due, paused }: { due: boolean; paused: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!due || paused) return;
    let gone = false;
    runPlanAction().then(
      (r) => {
        if (!gone && r.ok && r.changed > 0) router.refresh();
      },
      () => {}, // Offline: the next visit, or the cron, does it.
    );
    return () => {
      gone = true;
    };
  }, [due, paused, router]);
  return null;
}
