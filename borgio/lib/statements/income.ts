/**
 * What someone is paid now, from the payslips in a statement (DECISIONS.md
 * D45). Pay isn't an average: a job can end, start or change half-way, and one
 * month can have two payslips and the next none. When the last months tell a
 * different story, this says so instead of giving the old figure.
 */
export type Pay = { date: string; cents: number };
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

/** A payslip a month: two this close together belong to the same one. */
const APART = 20;
const day = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;
const median = (n: number[]) => {
  const s = [...n].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
};

/** Pay by month. Paid on the 1st and the 31st, October has two payslips and November none: the last one is November's. */
function byMonth(pays: Pay[], months: string[]): number[] {
  const sorted = [...pays].sort((a, b) => a.date.localeCompare(b.date));
  const inMonth = months.map((m) => sorted.filter((p) => p.date.startsWith(m)));
  const later = sorted.filter((p) => p.date.slice(0, 7) > months.at(-1)!);
  const two = (l: Pay[] | undefined) => l !== undefined && l.length >= 2 && day(l.at(-1)!.date) - day(l[0].date) >= APART;
  for (const [i, l] of inMonth.entries()) {
    if (l.length > 0) continue;
    if (two(inMonth[i - 1])) l.push(inMonth[i - 1].pop()!);
    else if (two(inMonth[i + 1])) l.push(inMonth[i + 1].shift()!);
    else if (i === inMonth.length - 1 && later.length > 0) l.push(later.shift()!); // It has come late, but it has come.
  }
  return inMonth.map((l) => l.reduce((s, p) => s + p.cents, 0));
}

export function incomeFrom(pays: Pay[], months: string[]): Income {
  const none: Income = { cents: null, state: "none", since: null, extraIn: null, extraCents: 0 };
  const all = months.length > 0 ? byMonth(pays, months).map((cents, i) => ({ month: months[i], cents })) : [];
  // The months before the first payslip say nothing about this job.
  const start = all.findIndex((m) => m.cents > 0);
  if (start === -1) return none;
  const job = all.slice(start);
  const lastPaid = job.findLastIndex((m) => m.cents > 0);
  if (lastPaid < job.length - 1) return { ...none, state: "stopped", since: job[lastPaid + 1].month };

  // One month with clearly more than the ones next to it is extra pay, or arrears. Two in a row are a rise.
  const extra = job.filter((m, i) => {
    const beside = [job[i - 1], job[i + 1]].filter(Boolean).map((x) => x.cents);
    return beside.length > 0 && m.cents > 1.3 * Math.max(...beside);
  });
  const usual = job.filter((m) => !extra.includes(m));
  const level = (l: typeof usual) => median(l.map((m) => m.cents));
  const even = (l: typeof usual) => l.every((m) => Math.abs(m.cents - level(l)) <= 0.15 * level(l));
  const from = usual.findIndex((_, i) => even(usual.slice(i)));
  const [before, now] = [usual.slice(0, from), usual.slice(from)];
  const changed = before.length >= 2 && Math.abs(level(before) - level(now)) > 0.15 * Math.max(level(before), level(now));

  if (!changed && job.length >= 12) return { ...none, cents: Math.round(job.slice(-12).reduce((s, m) => s + m.cents, 0) / 12), state: "steady" };
  const cents = level(changed ? now : usual);
  const since = changed ? now[0].month : null;
  const recent = extra.filter((m) => since === null || m.month > since);
  return { cents, state: changed ? "changed" : "steady", since, extraIn: recent.at(-1)?.month ?? null, extraCents: Math.round(recent.reduce((s, m) => s + m.cents - cents, 0) / 12) };
}
