/**
 * Where a 90-day plan stands today (DECISIONS.md D39). Pure: the caller loads
 * the tasks, the documents and the Passport. Dates are calendar days in
 * Madrid ("YYYY-MM-DD"); week 1 starts the day the plan is approved.
 */
import { completeness } from "../passport/completeness";
import type { AgentId, JsonObject } from "../agents/types";
import { upToDate } from "./agent-tasks";
import { requiredDocuments } from "../calculators/readiness";
import { stringField, type DocType, type PassportFields } from "../passport/fields";

export const PLAN_WEEKS = 13;

export type PlanOwner = "you" | "agent";
export type StoredPlanTask = {
  id: string;
  /** "plan.<key>" */
  titleKey: string;
  agent: AgentId;
  status: "queued" | "in_progress" | "waiting" | "done" | "blocked";
  params: Record<string, unknown>;
  /** The day its status last changed. */
  changedOn?: string;
};

export type PlanItem = {
  id: string;
  key: string;
  titleKey: string;
  agent: AgentId;
  owner: PlanOwner;
  week: number;
  params: Record<string, unknown>;
  /** "skipped": the user said it isn't for them. It neither counts nor comes back. */
  state: "done" | "skipped" | "late" | "now" | "upcoming";
  /** Ticked off by what the Passport or the documents say, not by hand. */
  byData: boolean;
  /** The user can tick it. Others follow the data, or are an agent's. */
  tickable: boolean;
  /** What the agent found, or what it needs (lib/plan/agent-tasks.ts). */
  result: JsonObject | null;
  /** An agent's task that can't go on without the user. */
  waiting: boolean;
};

export type PlanView = {
  startedOn: string;
  /** 1 to 13. Stays at 13 once finished. */
  week: number;
  finished: boolean;
  weeks: { week: number; state: "past" | "current" | "future"; items: PlanItem[] }[];
  /** The user's own tasks, done and in total. Skipped ones don't count. */
  done: number;
  total: number;
  /** The user's own tasks to do now: late ones first, then this week's. */
  mine: PlanItem[];
  /** The same, plus what they've done or skipped this week, in the same order: a tick doesn't make a task disappear. */
  now: PlanItem[];
  /** Uploads they said aren't for them. */
  skippedDocs: DocType[];
  /** What agents did in the last seven days. */
  news: PlanItem[];
  /** Agents' tasks that need something from the user. */
  waiting: PlanItem[];
  /** An agent has something to do, or to try again. */
  agentsDue: boolean;
};

export type PlanFacts = { passport: PassportFields; documentTypes: DocType[]; /** Demo visitors can't upload (D27). */ canUpload: boolean };

const DAY = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export function addDays(iso: string, days: number): string {
  return new Date(utc(iso) + days * DAY).toISOString().slice(0, 10);
}

/** 1 on the first seven days, 2 on the next… Never below 1. */
export function planWeek(startedOn: string, today: string): number {
  return Math.max(1, Math.floor((utc(today) - utc(startedOn)) / (7 * DAY)) + 1);
}

/** The last day of a plan week. */
export function weekEnds(startedOn: string, week: number): string {
  return addDays(startedOn, week * 7 - 1);
}

export const planPercent = (v: Pick<PlanView, "done" | "total">) => (v.total ? Math.round((v.done / v.total) * 100) : 0);

export const planKey = (titleKey: string) => titleKey.replace(/^plan\./, "");

/** Only the data says whether these are done: ticking one by hand could claim something that isn't true. */
export const DATA_TASKS = ["uploadDoc", "completeData", "addSpending"] as const;
const followsData = (key: string) => (DATA_TASKS as readonly string[]).includes(key);

/** Tasks whose answer is already in the data, so nobody has to tick them off (or can forget to). */
export function doneByData(key: string, params: Record<string, unknown>, facts: PlanFacts): boolean {
  switch (key) {
    case "uploadDoc":
      return facts.documentTypes.includes(params.doc as DocType);
    case "completeData":
      return completeness(facts.passport).missingCritical.length === 0;
    case "addSpending":
      return facts.passport["expenses.essential_monthly"] !== undefined && facts.passport["expenses.discretionary_monthly"] !== undefined;
    case "fixCredit":
      return facts.passport["debts.missed_payments"]?.value === false;
    default:
      return false;
  }
}

export function planView(startedOn: string, tasks: StoredPlanTask[], facts: PlanFacts, today: string): PlanView {
  const raw = planWeek(startedOn, today);
  const finished = raw > PLAN_WEEKS;
  const week = Math.min(raw, PLAN_WEEKS);
  const required = requiredDocuments(stringField(facts.passport, "employment.status"));
  const missingData = completeness(facts.passport).missingCritical.length;

  const items = tasks
    .map((t): PlanItem | null => {
      const key = planKey(t.titleKey);
      const taskWeek = Number(t.params.week);
      if (!Number.isInteger(taskWeek) || taskWeek < 1 || taskWeek > PLAN_WEEKS) return null;
      // Asking a demo visitor for something the demo doesn't allow helps nobody.
      if (key === "uploadDoc" && !facts.canUpload) return null;
      const byData = doneByData(key, t.params, facts);
      // After a change of job, some papers are no longer asked for.
      if (key === "uploadDoc" && !byData && !required.includes(t.params.doc as DocType)) return null;
      const result = upToDate((t.params.result ?? null) as JsonObject | null, facts.documentTypes);
      const skipped = t.status === "done" && t.params.skipped === true;
      const done = byData || (t.status === "done" && !skipped && !followsData(key));
      const params = key === "completeData" && !byData ? { ...t.params, count: missingData } : t.params;
      const state = done ? "done" : skipped ? "skipped" : taskWeek < raw ? "late" : taskWeek === raw ? "now" : "upcoming";
      const owner = t.params.owner === "you" ? "you" : "agent";
      return { id: t.id, key, titleKey: t.titleKey, agent: t.agent, owner, week: taskWeek, params, state, byData, tickable: owner === "you" && !byData && !followsData(key), result, waiting: owner === "agent" && t.status === "waiting" && !skipped };
    })
    .filter((x): x is PlanItem => x !== null)
    .sort((a, b) => a.week - b.week || order(a) - order(b));
  const changedOn = new Map(tasks.map((t) => [t.id, t.changedOn]));
  const doneThisWeek = (i: PlanItem) => {
    const day = changedOn.get(i.id);
    return (i.state === "done" || i.state === "skipped") && (i.week === raw || (!i.byData && day !== undefined && planWeek(startedOn, day) === raw));
  };
  const open = (i: PlanItem) => i.state === "late" || i.state === "now";
  const yours = items.filter((i) => i.owner === "you");
  const counted = yours.filter((i) => i.state !== "skipped");

  const agents = items.filter((i) => i.owner === "agent");
  // Today and the six days before: with a whole week more, each result would be in two weekly check-ins.
  const recent = (i: PlanItem) => typeof i.result?.on === "string" && i.result.on > addDays(today, -7);

  const byWeek = new Map<number, PlanItem[]>();
  for (const i of items) byWeek.set(i.week, [...(byWeek.get(i.week) ?? []), i]);

  return {
    startedOn,
    week,
    finished,
    weeks: [...byWeek.entries()].map(([w, list]) => ({
      week: w,
      state: finished || w < week ? ("past" as const) : w === week ? ("current" as const) : ("future" as const),
      items: [...list.filter((i) => i.owner === "you"), ...list.filter((i) => i.owner === "agent")],
    })),
    done: yours.filter((i) => i.state === "done").length,
    total: counted.length,
    mine: yours.filter(open),
    now: yours.filter((i) => open(i) || doneThisWeek(i)),
    skippedDocs: yours.filter((i) => i.key === "uploadDoc" && i.state === "skipped").map((i) => i.params.doc as DocType),
    news: agents.filter((i) => i.state === "done" && i.result?.outcome !== "superseded" && recent(i)),
    // Two agents after the same figure ask for it once.
    waiting: agents.filter((i) => i.waiting).filter((i, at, all) => i.result?.need === "permission" || all.findIndex((x) => x.result?.need === i.result?.need) === at),
    agentsDue: agents.some(open),
  };
}

const order = (i: PlanItem) => Number(i.params.order ?? 0);
