import Link from "next/link";
import { AgentAvatar } from "@/components/agents/agent-avatar";
import { CompleteTodoButton } from "@/components/savings/savings-forms";
import type { TaskRow } from "@/features/missions/queries";
import { AGENTS, type AgentId } from "@/lib/agents/types";
import { fmt, lookup, type Messages } from "@/lib/i18n";
import { formatEUR } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/types";

export function taskTitle(t: TaskRow, m: Messages, locale: Locale): string {
  const vars: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(t.params)) {
    if (k === "amount" || k === "price") vars[k] = formatEUR(Number(v), locale);
    else if (k === "doc") vars[k] = lookup(m, `docTypes.${String(v)}`);
    else if (typeof v === "string" || typeof v === "number") vars[k] = v;
  }
  const base = fmt(lookup(m, t.titleKey), vars);
  return typeof t.params.week === "number" ? `${base} (${fmt(m.missionControl.weekParam, { n: t.params.week })})` : base;
}

const COLUMNS: { status: TaskRow["status"]; label: (m: Messages) => string }[] = [
  { status: "queued", label: (m) => m.missionControl.colQueued },
  { status: "in_progress", label: (m) => m.missionControl.colInProgress },
  { status: "waiting", label: (m) => m.missionControl.colWaiting },
  { status: "blocked", label: (m) => m.missionControl.colBlocked },
  { status: "done", label: (m) => m.missionControl.colDone },
];

/** Spending cuts are carried out, and confirmed, on the Savings screen: those cards lead there. */
function TaskBody({ task, children }: { task: TaskRow; children: React.ReactNode }) {
  const row = "flex gap-2 p-2";
  if (task.titleKey === "cuts.cap_discretionary") {
    return (
      <div className="space-y-2 p-2">
        <div className="flex gap-2">{children}</div>
        {task.status !== "done" && <CompleteTodoButton id={task.id} />}
      </div>
    );
  }
  return task.titleKey.startsWith("cuts.") ? (
    <Link href="/app/savings" className={`${row} rounded-md hover:bg-muted`}>{children}</Link>
  ) : (
    <div className={row}>{children}</div>
  );
}

export function TaskBoard({ tasks, m, locale }: { tasks: TaskRow[]; m: Messages; locale: Locale }) {
  const cols = COLUMNS.map((c) => ({ ...c, items: tasks.filter((t) => t.status === c.status) })).filter((c) => c.items.length > 0);
  if (!cols.length) return <p className="text-sm text-muted-foreground">{m.missionControl.boardEmpty}</p>;
  return (
    <div id="tareas" className="-mx-1 flex scroll-mt-20 snap-x gap-3 overflow-x-auto px-1 pb-2" data-testid="task-board">
      {cols.map((col) => (
        <section key={col.status} className="w-64 shrink-0 snap-start rounded-lg bg-muted/50 p-2" aria-label={col.label(m)}>
          <h3 className="mb-2 flex items-center justify-between px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {col.label(m)}
            <span className="rounded bg-card px-1.5 py-0.5 tabular-nums">{col.items.length}</span>
          </h3>
          <ul className="space-y-2">
            {col.items.slice(0, col.status === "done" ? 8 : 20).map((t) => (
              <li key={t.id} className="rounded-md border bg-card text-sm shadow-xs">
                <TaskBody task={t}>
                  {(AGENTS as readonly string[]).includes(t.agent) && <AgentAvatar agent={t.agent as AgentId} size="sm" />}
                  <span className="min-w-0">{taskTitle(t, m, locale)}</span>
                </TaskBody>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
