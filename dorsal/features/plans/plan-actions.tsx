'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, inputClass } from '@/components/ui/field';
import { copy } from '@/lib/copy/es-ES';
import { useAction } from '@/lib/use-action';
import { cancelPlan, leavePlan } from './actions';

/**
 * Leaving.
 *
 * `cost` comes from the database (leave_cost), not from a clock in the browser,
 * so the sentence someone agrees to is the same rule that will be written to
 * their reliability history. The confirmation is a real step: under twelve
 * hours this counts against them and they should be told before, not after.
 */
export function LeaveButton({
  planId,
  cost,
}: {
  planId: string;
  cost: 'early_cancel' | 'late_cancel';
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, run] = useAction();

  if (!confirming) {
    return (
      <div className="flex flex-col gap-2">
        {error ? (
          <p role="alert" className="text-aviso">
            {error}
          </p>
        ) : null}
        <Button variant="destructive" className="w-full" onClick={() => setConfirming(true)}>
          {copy.plan.leave}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 border border-borde bg-linea p-3">
      <p>{cost === 'late_cancel' ? copy.plan.leaveConfirmLate : copy.plan.leaveConfirmEarly}</p>
      <div className="flex gap-3">
        <Button variant="secondary" className="flex-1" onClick={() => setConfirming(false)}>
          {copy.plan.leaveCancel}
        </Button>
        <Button
          variant="destructive"
          className="flex-1"
          disabled={pending}
          onClick={() =>
            run(
              () => leavePlan(planId),
              (result) => {
                if (result.ok) return router.replace('/mis-planes');
                setConfirming(false);
                setError(result.error);
              },
            )
          }
        >
          {copy.plan.leaveConfirm}
        </Button>
      </div>
    </div>
  );
}

/**
 * What the host can do, which depends on when it is.
 *
 * Before the plan: everything. Once it has started there is nothing left to
 * edit, and cancelling stays only until it ends — a storm ten minutes in is a
 * reason, and afterwards it would erase who came. Repeating it is always there,
 * and a plan that went well is when people want it.
 *
 * Cancelling needs a reason; the database refuses without one.
 */
export function HostControls({
  planId,
  repeatsWeekly,
  started,
  ended,
}: {
  planId: string;
  repeatsWeekly: boolean;
  started: boolean;
  ended: boolean;
}) {
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const [pending, run] = useAction();

  function cancel(scope: 'week' | 'all') {
    setError(undefined);
    run(
      () => cancelPlan(planId, reason, scope),
      (result) => (result.ok ? setCancelling(false) : setError(result.error)),
    );
  }

  const cannotCancel = pending || reason.trim().length === 0;

  if (!cancelling) {
    return (
      <div className="flex flex-col gap-3">
        {ended ? <p className="text-tinta-60">{copy.plan.finished}</p> : null}
        {repeatsWeekly ? (
          <p className="text-[15px] text-tinta-60">{copy.plan.repeatsWeekly}</p>
        ) : null}
        <div className="flex gap-3">
          {started ? null : (
            <Link
              href={`/planes/${planId}/editar`}
              className="tap inline-flex flex-1 items-center justify-center rounded-[4px] border border-borde bg-linea px-4 font-medium"
            >
              {copy.plan.edit}
            </Link>
          )}
          {/* One more of the same, next week. The form does the work; this is
              only the shortcut to it. */}
          <Link
            href={`/planes/nuevo?copiar=${planId}`}
            className="tap inline-flex flex-1 items-center justify-center rounded-[4px] border border-borde bg-linea px-4 font-medium"
          >
            {copy.plan.duplicate}
          </Link>
        </div>
        {ended ? null : (
          <Button variant="destructive" className="w-full" onClick={() => setCancelling(true)}>
            {copy.plan.cancelPlan}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 border border-borde bg-linea p-3">
      <h2 className="font-display text-xl font-bold">{copy.plan.cancelTitle}</h2>
      <Field label={copy.plan.cancelReasonLabel} help={copy.plan.cancelHelp} error={error}>
        {(props) => (
          <input
            {...props}
            className={inputClass}
            placeholder={copy.plan.cancelReasonPlaceholder}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={200}
          />
        )}
      </Field>
      <p className="text-[15px] text-tinta-60">{copy.plan.cancelNotice}</p>
      {repeatsWeekly ? (
        // Both answers are common and the wrong one is expensive either way,
        // so the button says which it is instead of a setting saying it.
        <>
          <p className="text-[15px]">{copy.plan.cancelWeekHelp}</p>
          <Button variant="destructive" disabled={cannotCancel} onClick={() => cancel('week')}>
            {copy.plan.cancelWeek}
          </Button>
          <Button variant="destructive" disabled={cannotCancel} onClick={() => cancel('all')}>
            {copy.plan.cancelSeries}
          </Button>
          <Button variant="secondary" onClick={() => setCancelling(false)}>
            {copy.plan.cancelKeep}
          </Button>
        </>
      ) : (
        <div className="flex gap-3">
          <Button variant="secondary" className="flex-1" onClick={() => setCancelling(false)}>
            {copy.plan.cancelKeep}
          </Button>
          <Button
            variant="destructive"
            className="flex-1"
            disabled={cannotCancel}
            onClick={() => cancel('all')}
          >
            {copy.plan.cancelConfirm}
          </Button>
        </div>
      )}
    </div>
  );
}
