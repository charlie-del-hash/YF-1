"use client";

import { createContext, useContext, useState } from "react";
import { Check } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { useSetTask } from "./use-set-task";

type Closed = { id: string; text: string; state: "done" | "skipped" };
const Remember = createContext<(closed: Closed) => void>(() => {});

/**
 * Around the next step on home. When a task is ticked there, the next one
 * takes its place, so this keeps the last one within reach to undo.
 */
export function TaskUndo({ children }: { children: React.ReactNode }) {
  const { m } = useI18n();
  const [last, setLast] = useState<Closed | null>(null);
  const { pending, error, set } = useSetTask();
  const change = (closed: Closed | null) => {
    setLast(closed);
    // The button just used is about to go: keyboard focus goes to what's next.
    document.getElementById("next-step-title")?.focus({ preventScroll: true });
  };
  return (
    <Remember value={change}>
      {children}
      {last && (
        <p className="mt-2 px-1 text-sm text-muted-foreground" data-testid="task-undo">
          {fmt(last.state === "done" ? m.planView.justDone : m.planView.justSkipped, { task: last.text })}{" "}
          <button type="button" disabled={pending} className="py-1 font-medium text-primary underline underline-offset-4" onClick={() => set(last.id, "open", { onOk: () => change(null) })}>
            {m.planView.undo}
          </button>
          {error && (
            <span role="alert" className="ml-2 text-destructive">
              {m.common.errorGeneric}
            </span>
          )}
        </p>
      )}
    </Remember>
  );
}

/** For the next step on home: only the person knows whether it's done, or isn't for them. */
export function NextTaskButtons({ id, text, tickable, variant }: { id: string; text: string; tickable: boolean; variant: "default" | "outline" }) {
  const { m } = useI18n();
  const remember = useContext(Remember);
  const { pending, error, set } = useSetTask();
  const close = (state: Closed["state"]) => set(id, state, { onOk: () => remember({ id, text, state }) });
  return (
    <>
      {tickable && (
        <Button variant={variant} disabled={pending} data-testid="next-task-done" onClick={() => close("done")}>
          <Check />
          {pending ? m.common.saving : m.nextStep.taskDone}
        </Button>
      )}
      <Button variant="ghost" disabled={pending} data-testid="next-task-skip" onClick={() => close("skipped")}>
        {m.planView.skip}
      </Button>
      {error && (
        <p role="alert" className="w-full text-sm text-destructive">
          {m.common.errorGeneric}
        </p>
      )}
    </>
  );
}
