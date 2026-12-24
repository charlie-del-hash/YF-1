/**
 * The one thing to do next (DECISIONS.md D37). Home shows it first, so nobody
 * has to work out where to start. Pure: the caller loads the facts.
 */
import type { MissionKind } from "./agents/types";
import { ASSESSMENT_FIELDS, requiredDocuments } from "./calculators/readiness";
import { numberField, stringField, type DocType, type PassportFieldKey, type PassportFields } from "./passport/fields";
import type { Need } from "./plan/agent-tasks";
import type { PlanItem } from "./plan/state";

export type NextStep =
  | { kind: "approve"; count: number }
  | { kind: "resume" }
  | { kind: "blocked"; mission: MissionKind; missionId: string }
  | { kind: "complete_data"; fields: PassportFieldKey[] }
  | { kind: "wait"; mission: MissionKind; missionId: string }
  | { kind: "start_plan" }
  | { kind: "plan_task"; task: PlanItem; more: number }
  | { kind: "agent_waiting"; task: PlanItem; need: Need }
  | { kind: "plan_finished" }
  | { kind: "upload_document"; doc: DocType; missing: number }
  | { kind: "todos"; count: number }
  | { kind: "add_costs" }
  | { kind: "cut_spending" }
  | { kind: "all_set" };

export type NextStepInput = {
  passport: PassportFields;
  documentTypes: DocType[];
  /** Demo visitors can't upload (D27), so they're never asked to. */
  canUpload: boolean;
  paused: boolean;
  pendingApprovals: number;
  /** Missions the agents are still working on, newest first. */
  working: { id: string; kind: MissionKind }[];
  /** Missions stopped because an agent lacks a permission, newest first. */
  blocked: { id: string; kind: MissionKind }[];
  /** To-dos from approved spending cuts, still open. */
  openTodos: number;
  /** Bills or variable spending the Savings agent could look at. */
  hasSpendingData: boolean;
  /** The latest 90-day plan: none yet, approved, past its 13 weeks, or turned down. */
  plan: "none" | "active" | "finished" | "declined";
  /** The user's own plan tasks for now, late ones first. */
  planTasks: PlanItem[];
  /** Agents' plan tasks that need something from the user. */
  waitingTasks: PlanItem[];
  /** Uploads they skipped in the plan: not asked for again. */
  skippedDocs: DocType[];
  /** Whether a "cut spending" mission has already finished. */
  cutsReviewed: boolean;
};

/**
 * In order: what blocks the agents, what they're doing, then the most useful
 * thing not done yet. Data someone chose not to give in onboarding is only
 * asked for again when a calculation can't run without it.
 */
export function nextStep(i: NextStepInput): NextStep {
  if (i.pendingApprovals > 0) return { kind: "approve", count: i.pendingApprovals };
  const step = unpausedStep(i);
  // Paused agents can't do any of these, so the first thing is to resume them.
  return i.paused && NEEDS_AGENTS.has(step.kind) ? { kind: "resume" } : step;
}

const NEEDS_AGENTS = new Set<NextStep["kind"]>(["wait", "blocked", "start_plan", "plan_finished", "cut_spending"]);

function unpausedStep(i: NextStepInput): NextStep {
  const [stuck] = i.blocked;
  if (stuck) return { kind: "blocked", mission: stuck.kind, missionId: stuck.id };

  const missing = ASSESSMENT_FIELDS.filter((k) => i.passport[k] === undefined);
  if (missing.length > 0) return { kind: "complete_data", fields: missing };

  const [current] = i.working;
  if (current) return { kind: "wait", mission: current.kind, missionId: current.id };

  const wantsHome = stringField(i.passport, "goals.home_intent") !== "none";
  if (wantsHome && i.plan === "none") return { kind: "start_plan" };

  if (wantsHome && i.plan === "finished") return { kind: "plan_finished" };

  const [task] = i.planTasks;
  if (wantsHome && task) return { kind: "plan_task", task, more: i.planTasks.length - 1 };

  const [waiting] = i.waitingTasks;
  if (wantsHome && waiting?.result?.need) return { kind: "agent_waiting", task: waiting, need: waiting.result.need as Need };

  if (wantsHome && i.canUpload) {
    const docs = requiredDocuments(stringField(i.passport, "employment.status")).filter((d) => !i.documentTypes.includes(d) && !i.skippedDocs.includes(d));
    if (docs.length > 0) return { kind: "upload_document", doc: docs[0], missing: docs.length };
  }
  if (i.openTodos > 0) return { kind: "todos", count: i.openTodos };
  if (!i.hasSpendingData) {
    // No bills and 0 € of variable spending is an answer too: there's nothing to add, or to cut.
    return numberField(i.passport, "expenses.discretionary_monthly") === undefined ? { kind: "add_costs" } : { kind: "all_set" };
  }
  if (!i.cutsReviewed) return { kind: "cut_spending" };
  return { kind: "all_set" };
}
