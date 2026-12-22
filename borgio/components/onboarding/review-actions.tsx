"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowRight, Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { answerOnboarding, finishOnboarding } from "@/features/onboarding/actions";
import { useI18n } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

/** The chat keeps the page at the bottom, so the review has to start at its own top, and say so to a screen reader. */
export function ReviewHeading({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <h2 ref={ref} tabIndex={-1} className="text-lg font-semibold outline-none" data-testid="review-heading">
      {children}
    </h2>
  );
}

export function FinishButton() {
  const { m } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  return (
    <div className="space-y-1">
      <Button
        className="w-full"
        size="lg"
        disabled={pending}
        data-testid="onboarding-finish"
        onClick={() =>
          start(async () => {
            setError(false);
            try {
              const r = await finishOnboarding();
              if (!r.ok) return setError(true);
              router.push("/app");
            } catch {
              setError(true);
            }
          })
        }
      >
        {pending ? m.common.saving : m.onboarding.reviewCta}
        <ArrowRight />
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {m.common.errorGeneric}
        </p>
      )}
    </div>
  );
}

/** The name isn't a Passport field, so it has its own small editor here. */
export function NameEditor({ current }: { current: string | null }) {
  const { m } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={`${current ? m.common.edit : m.passport.add}: ${m.settings.nameLabel}`} data-testid="edit-name">
          {current ? <Pencil /> : <Plus />}
          {current ? m.common.edit : m.passport.add}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={m.common.close}>
        <DialogHeader>
          <DialogTitle>{m.onboarding.q.name}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const value = String(new FormData(e.currentTarget).get("name") ?? "").trim();
            start(async () => {
              setError(false);
              try {
                const r = await answerOnboarding({ step: 0, value });
                if (!r.ok) return setError(true);
                setOpen(false);
                router.refresh();
              } catch {
                setError(true);
              }
            });
          }}
        >
          <Input name="name" defaultValue={current ?? ""} aria-label={m.settings.nameLabel} autoComplete="given-name" maxLength={80} required autoFocus aria-invalid={error} />
          {error && <p role="alert" className="text-sm text-destructive">{m.common.errorGeneric}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>{m.common.cancel}</Button>
            <Button type="submit" disabled={pending}>{pending ? m.common.saving : m.common.save}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
