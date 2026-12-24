"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { addGoal, addRecurringCost, addToGoal, completeTodo, confirmCancelled, confirmChanged, deleteRecurringCost, dropTodo } from "@/features/savings/actions";
import { fmt } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { formatEUR } from "@/lib/i18n/format";
import { parseEuroInput } from "@/lib/i18n/parse";
import { COST_CATEGORIES, startsEssential, USUAL_BILLS, type CostCategory, type UsualBill } from "@/lib/savings/usual-bills";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  const run = (fn: () => Promise<{ ok: boolean }>, onOk?: () => void) =>
    start(async () => {
      setError(false);
      try {
        const r = await fn();
        if (!r.ok) return setError(true);
        onOk?.();
        router.refresh();
      } catch {
        setError(true);
      }
    });
  return { pending, error, run, setError };
}

export function ConfirmCancelledButton({ id }: { id: string }) {
  const { m } = useI18n();
  const { pending, run } = useAction();
  return (
    <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => confirmCancelled(id))} title={m.savings.confirmHint} data-testid="confirm-cancelled">
      <CheckCircle2 />
      {m.savings.confirmCancelled}
    </Button>
  );
}

/** For a bill to renegotiate or switch: asks what it costs now, so only the difference counts. */
export function ConfirmChangedDialog({ id, name, currentCents, perYear }: { id: string; name: string; currentCents: number; perYear: boolean }) {
  const { m, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const { pending, error, run, setError } = useAction();
  const inputId = `new-amount-${id}`;
  const unit = perYear ? m.common.perYear : m.common.perMonth;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" data-testid="confirm-changed">
          <CheckCircle2 />
          {m.savings.confirmChanged}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={m.common.close}>
        <DialogHeader>
          <DialogTitle>{fmt(m.savings.changedTitle, { name })}</DialogTitle>
          <DialogDescription>{fmt(m.savings.changedBody, { amount: `${formatEUR(currentCents, locale)}${unit}` })}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const amount = parseEuroInput(String(new FormData(e.currentTarget).get("amount") ?? ""));
            if (amount === null || amount <= 0 || amount >= currentCents) return setError(true);
            run(() => confirmChanged({ id, newAmountCents: amount }), () => setOpen(false));
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor={inputId}>{perYear ? m.savings.changedLabelYear : m.savings.changedLabelMonth}</Label>
            <Input id={inputId} name="amount" inputMode="decimal" required autoFocus aria-invalid={error} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{m.savings.changedError}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>{m.common.cancel}</Button>
            <Button type="submit" disabled={pending}>{pending ? m.common.saving : m.common.save}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "Done" only for to-dos without a bill (the rest are finished on the bill), and "drop it" for all. */
export function TodoButtons({ id, canFinishHere }: { id: string; canFinishHere: boolean }) {
  const { m } = useI18n();
  const { pending, error, run } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-2 pl-8">
      {canFinishHere && (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => completeTodo(id))} data-testid="todo-done">
          <CheckCircle2 />
          {m.missionControl.markDone}
        </Button>
      )}
      <Button size="sm" variant="ghost" className="text-muted-foreground" disabled={pending} onClick={() => run(() => dropTodo(id))} data-testid="todo-drop">
        {m.missionControl.dropTodo}
      </Button>
      {error && <p role="alert" className="text-xs text-destructive">{m.common.errorGeneric}</p>}
    </div>
  );
}

export function DeleteCostButton({ id, name }: { id: string; name: string }) {
  const { m } = useI18n();
  const { pending, run } = useAction();
  return (
    <Button size="icon" variant="ghost" disabled={pending} aria-label={`${m.savings.deleteCost}: ${name}`} onClick={() => run(() => deleteRecurringCost(id))}>
      <Trash2 />
    </Button>
  );
}

/** One button per usual bill not on the list yet. Name and type come filled in; the amount never does. */
export function QuickAddCosts({ have = [], withOther }: { have?: string[]; withOther?: boolean }) {
  return (
    <div className="flex flex-wrap gap-2" data-testid="quick-costs">
      {USUAL_BILLS.filter((b) => !have.includes(b.category)).map((preset) => (
        <AddCostDialog key={preset.category} preset={preset} />
      ))}
      {withOther && <AddCostDialog />}
    </div>
  );
}

export function AddCostDialog({ preset }: { preset?: UsualBill }) {
  const { m } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus />
          {preset ? m.costCategories[preset.category] : m.savings.addCost}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={m.common.close}>
        <DialogHeader>
          <DialogTitle>{m.savings.addCost}</DialogTitle>
        </DialogHeader>
        <CostForm preset={preset} onSaved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** Its own component, so every opening starts clean. */
function CostForm({ preset, onSaved }: { preset?: UsualBill; onSaved: () => void }) {
  const { m } = useI18n();
  const { pending, error, run, setError } = useAction();
  const [category, setCategory] = useState<CostCategory>(preset?.category ?? "other");
  // Follows the type of bill until they say otherwise.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const essential = chosen ?? startsEssential(category);
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const amount = parseEuroInput(String(f.get("amount") ?? ""));
        if (!amount) return setError(true);
        run(
          () =>
            addRecurringCost({
              name: String(f.get("name") ?? ""),
              category: String(f.get("category")) as CostCategory,
              amountCents: amount,
              frequency: f.get("frequency") === "yearly" ? "yearly" : "monthly",
              essential: f.get("essential") === "on",
            }),
          onSaved,
        );
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="cost-name">{m.savings.costName}</Label>
        <Input id="cost-name" name="name" required maxLength={80} defaultValue={preset ? m.costCategories[preset.category] : undefined} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="cost-amount">{m.savings.costAmount}</Label>
          <Input id="cost-amount" name="amount" inputMode="decimal" required autoFocus={preset !== undefined} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="cost-frequency">{m.savings.costFrequency}</Label>
          <select id="cost-frequency" name="frequency" className="h-10 rounded-md border border-input bg-card px-3 text-base md:text-sm">
            <option value="monthly">{m.savings.monthlyOpt}</option>
            <option value="yearly">{m.savings.yearlyOpt}</option>
          </select>
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="cost-category">{m.savings.costCategory}</Label>
        <select id="cost-category" name="category" value={category} onChange={(e) => setCategory(e.target.value as CostCategory)} className="h-10 rounded-md border border-input bg-card px-3 text-base md:text-sm">
          {COST_CATEGORIES.map((c) => (
            <option key={c} value={c}>{m.costCategories[c]}</option>
          ))}
        </select>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="essential" checked={essential} onChange={(e) => setChosen(e.target.checked)} className="size-4 accent-[var(--primary)]" />
        {m.savings.costEssential}
      </label>
      {error && <p role="alert" className="text-sm text-destructive">{m.savings.formError}</p>}
      <DialogFooter>
        <Button type="submit" disabled={pending}>{pending ? m.common.saving : m.common.save}</Button>
      </DialogFooter>
    </form>
  );
}

export function AddGoalDialog() {
  const { m } = useI18n();
  const [open, setOpen] = useState(false);
  const { pending, error, run, setError } = useAction();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus />
          {m.savings.addGoal}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={m.common.close}>
        <DialogHeader>
          <DialogTitle>{m.savings.addGoal}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const target = parseEuroInput(String(f.get("target") ?? ""));
            const monthly = parseEuroInput(String(f.get("monthly") ?? "0") || "0");
            if (!target || monthly === null) return setError(true);
            run(() => addGoal({ name: String(f.get("name") ?? ""), targetCents: target, monthlyCents: monthly }), () => setOpen(false));
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="goal-name">{m.savings.goalName}</Label>
            <Input id="goal-name" name="name" required maxLength={80} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="goal-target">{m.savings.goalTarget}</Label>
              <Input id="goal-target" name="target" inputMode="decimal" required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="goal-monthly">{m.savings.goalMonthly}</Label>
              <Input id="goal-monthly" name="monthly" inputMode="decimal" />
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{m.savings.formError}</p>}
          <DialogFooter>
            <Button type="submit" disabled={pending}>{pending ? m.common.saving : m.common.save}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AddToGoalForm({ id, name }: { id: string; name: string }) {
  const { m } = useI18n();
  const { pending, error, run, setError } = useAction();
  const inputId = `add-${id}`;
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const amount = parseEuroInput(String(new FormData(form).get("amount") ?? ""));
        if (!amount) return setError(true);
        run(() => addToGoal({ id, amountCents: amount }), () => form.reset());
      }}
    >
      <div className="grid flex-1 gap-1">
        <label htmlFor={inputId} className="sr-only">{fmt(m.savings.addSavedLabel, { name })}</label>
        <Input id={inputId} name="amount" inputMode="decimal" placeholder="100" className="h-8" aria-invalid={error} />
      </div>
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>{m.savings.addSaved}</Button>
    </form>
  );
}
