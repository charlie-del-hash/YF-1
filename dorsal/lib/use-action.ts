'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import { attempt } from './actions';

/** How often to look again while an answer is on its way to the screen. */
const NUDGE_MS = 400;

/**
 * Runs a server action, hands over its result, and makes sure it is painted.
 *
 * The reply to an action that revalidates carries the new page in pieces. The
 * React inside Next 15 can miss the last one: a piece that lands while it is in
 * the middle of rendering is neither used nor written down
 * (`pingSuspendedRoot`, in the build of August 2025 that every 15.5 ships), and
 * the update then waits for ever for something it already has. On a busy server
 * that was about once in forty: the plan was cancelled in the database, and the
 * screen went on offering to cancel it.
 *
 * Any update at all makes React look again at everything it was waiting for. So
 * while the transition is open, this makes a small one. It costs one render of
 * the component that asked, and stops by itself when the new page is up.
 *
 * Newer React writes the missed piece down. Delete the effect when Next is
 * upgraded to 16, and check with e2e/dentro on a loaded machine.
 *
 * `done` runs inside the same transition on purpose: after an `await` a plain
 * setState is outside it, and would repaint the old page with the new one
 * half-way in. That includes navigating, so a form stays "Guardando…" until the
 * page it leads to is there.
 */
export function useAction() {
  const [pending, startTransition] = useTransition();
  const [, nudge] = useState(0);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => nudge((n) => n + 1), NUDGE_MS);
    return () => window.clearInterval(timer);
  }, [pending]);

  const run = useCallback(
    <T extends { ok: boolean }>(
      action: () => Promise<T>,
      done: (result: T | { ok: false; error: string }) => void,
    ) => {
      startTransition(async () => {
        const result = await attempt(action);
        startTransition(() => done(result));
      });
    },
    [],
  );

  return [pending, run] as const;
}
