/**
 * What someone is paid now, from the payslips in a statement (DECISIONS.md
 * D45). Pay isn't an average: a job can end, start or change half-way, and one
 * month can have two payslips and the next none. When the last months tell a
 * different story, this says so instead of giving the old figure.
 */
/** `payer` only tells one payer from another; it's never shown. A negative one undoes a payslip. */
export type Pay = { date: string; cents: number; payer: string };
export type Income = {
  /** What comes in a month, as far as the last months show. Null if pay has stopped, or there is none. */
  cents: number | null;
  state: "steady" | "changed" | "stopped" | "none";
  /** The month it changed or stopped. */
  since: string | null;
  /** The last month with clearly more than usual: it may be extra pay. */
  extraIn: string | null;
  /** What that adds a month, shared over twelve. */
  extraCents: number;
};

type Month = { month: string; cents: number };
const dayOfMonth = (date: string) => Number(date.slice(8));
const shift = (month: string, by: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1)).toISOString().slice(0, 7);
export const median = (n: number[]) => {
  const s = [...n].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
};

/** Without the payslips that were undone. */
function standing(pays: Pay[]): Pay[] {
  const left: Pay[] = [];
  for (const p of [...pays].sort((a, b) => a.date.localeCompare(b.date))) {
    if (p.cents > 0) left.push(p);
    else {
      const undone = left.findLastIndex((x) => x.payer === p.payer && x.cents === -p.cents);
      if (undone !== -1) left.splice(undone, 1);
    }
  }
  return left;
}

/**
 * The month each payslip is for. Everyone has a usual payday: for someone paid
 * at the end of the month, one on the 1st is the month before's; for someone
 * paid on the 1st, one on the 31st is the next one's.
 */
function forMonths(pays: Pay[]): Map<string, Pay[]> {
  const habit = (l: Pay[]) => {
    const on = (from: number, to: number) => l.filter((p) => dayOfMonth(p.date) >= from && dayOfMonth(p.date) <= to).length;
    // As many at each end: most people are paid at the end.
    return { atTheEnd: on(20, 31) > 0 && on(20, 31) >= on(1, 5), atTheStart: on(1, 5) > on(28, 31) };
  };
  const everyone = habit(pays);
  const months = new Map<string, Pay[]>();
  for (const p of pays) {
    const own = pays.filter((x) => x.payer === p.payer);
    const { atTheEnd, atTheStart } = own.length > 1 ? habit(own) : everyone;
    const day = dayOfMonth(p.date);
    const month = shift(p.date.slice(0, 7), atTheEnd && day <= 5 ? -1 : atTheStart && day >= 28 ? 1 : 0);
    months.set(month, [...(months.get(month) ?? []), p]);
  }
  return months;
}

/** `to` is the last day in the file: if the month isn't over, its payday may still be to come. */
export function incomeFrom(pays: Pay[], months: string[], to: string): Income {
  const none: Income = { cents: null, state: "none", since: null, extraIn: null, extraCents: 0 };
  if (months.length === 0) return none;
  const paidIn = forMonths(standing(pays));
  const countIn = (month: string) => paidIn.get(month)?.length ?? 0;
  const last = months.at(-1)!;
  const over = to >= new Date(Date.parse(`${shift(last, 1)}-01T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  // Only if the month before was paid later in the month than the file goes: `to` is the last movement, not the end of the period.
  const toCome = !over && months.length > 1 && (paidIn.get(months.at(-2)!) ?? []).some((p) => p.date.slice(0, 7) > months.at(-2)! || dayOfMonth(p.date) > dayOfMonth(to));
  const known = toCome && countIn(last) < countIn(months.at(-2)!) ? months.slice(0, -1) : months;
  const all = known.map((month): Month => ({ month, cents: (paidIn.get(month) ?? []).reduce((s, p) => s + p.cents, 0) }));

  // The months before the first payslip say nothing about this job.
  const start = all.findIndex((m) => m.cents > 0);
  if (start === -1) return none;
  const job = all.slice(start);
  const lastPaid = job.findLastIndex((m) => m.cents > 0);
  if (lastPaid < job.length - 1) {
    // Nothing in the last whole month, but something since: late, or from somewhere else. It's the latest there is.
    const later = [...paidIn.keys()].filter((m) => m > known.at(-1)!).sort()[0];
    if (later === undefined) return { ...none, state: "stopped", since: job[lastPaid + 1].month };
    job.push({ month: later, cents: paidIn.get(later)!.reduce((s, p) => s + p.cents, 0) });
  }

  const paid = job.filter((m) => m.cents > 0);
  const level = (l: Month[]) => median(l.map((m) => m.cents));
  const near = (a: { cents: number } | undefined, b: { cents: number }) => a !== undefined && Math.abs(a.cents - b.cents) <= 0.15 * Math.max(a.cents, b.cents);
  // Two different months can't say which one is usual.
  if (paid.length === 2 && !near(paid[0], paid[1])) return { ...none, cents: paid[1].cents, state: "changed", since: paid[1].month };

  // One month with clearly more than usual, and than the ones next to it, is extra pay or arrears. Two in a row are a rise.
  const extra = paid.filter((m, i) => m.cents > 1.3 * level(paid) && !near(paid[i - 1], m) && !near(paid[i + 1], m));
  const usual = paid.filter((m) => !extra.includes(m));
  // What's paid now is what the last month looks like. If it was like that before too, nothing has changed.
  const latest = usual.at(-1)!;
  const from = usual.findLastIndex((m) => !near(m, latest)) + 1;
  const [before, now] = [usual.slice(0, from), usual.slice(from)];
  const changed = before.length > 0 && !before.some((m) => near(m, latest));

  if (!changed && job.length >= 12) return { ...none, cents: Math.round(job.slice(-12).reduce((s, m) => s + m.cents, 0) / 12), state: "steady" };
  const cents = changed ? level(now) : near({ cents: level(usual) }, latest) ? level(usual) : level(usual.filter((m) => near(m, latest)));
  const since = changed ? now[0].month : null;
  const recent = extra.filter((m) => since === null || m.month > since);
  return { cents, state: changed ? "changed" : "steady", since, extraIn: recent.at(-1)?.month ?? null, extraCents: Math.round(recent.reduce((s, m) => s + m.cents - cents, 0) / 12) };
}
