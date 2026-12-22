/**
 * Runs the agents' part of an approved 90-day plan (DECISIONS.md D40), under
 * the same rules as missions: pause-all, per-agent permissions, the activity
 * log, and nothing twice. Called by an open screen and by the daily cron.
 */
import { startMission, type EngineDeps } from "../agents/engine";
import { isAllowed } from "../agents/registry";
import type { PlanTaskRecord } from "../agents/store";
import type { EngineData, JsonObject, MissionRecord } from "../agents/types";
import { str } from "../agents/missions/shared";
import { getMessages } from "../i18n";
import { todayMadrid } from "../i18n/format";
import { AGENT_TASKS, superseded, waiting, type AgentTaskOutcome } from "./agent-tasks";
import { PLAN_WEEKS, planKey, planView, planWeek, type PlanView } from "./state";
import { planSummary } from "./summary";

/** After this long, whoever was running a task is gone. */
const STALE_MS = 10 * 60_000;

export type PlanRun = { paused: boolean; changed: number; startedMissions: string[] };
type RunningPlan = { mission: MissionRecord; startedOn: string; result: JsonObject };

/** The latest approved plan, if its tasks have dates (D39). */
async function runningPlan(deps: EngineDeps, userId: string): Promise<RunningPlan | null> {
  const [mission] = (await deps.store.listMissions(userId, ["completed"]))
    .filter((m) => m.kind === "mortgage_ready_90" && m.result?.activated === true)
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const startedOn = str(mission?.result ?? undefined, "startedOn");
  return mission?.result && startedOn ? { mission, startedOn, result: mission.result } : null;
}

export async function runPlanTasks(deps: EngineDeps, userId: string): Promise<PlanRun> {
  const { store } = deps;
  const now = deps.now?.() ?? new Date();
  const today = todayMadrid(now);
  const run: PlanRun = { paused: false, changed: 0, startedMissions: [] };

  const plan = await runningPlan(deps, userId);
  if (!plan) return run;
  const data = await store.loadData(userId);
  if (data.paused) return { ...run, paused: true };

  const week = planWeek(plan.startedOn, today);
  const due = (await store.listPlanTasks(userId, plan.mission.id))
    .filter((t) => t.params.owner === "agent" && Number(t.params.week) <= week && t.status !== "done")
    .filter((t) => t.status !== "in_progress" || now.getTime() - Date.parse(t.updatedAt) > STALE_MS)
    .sort((a, b) => Number(a.params.week) - Number(b.params.week));
  if (due.length === 0) return run;

  const missions = await store.listMissions(userId, ["running", "waiting_approval", "blocked", "completed"]);
  // One from before the plan counts too while it's open: two proposals for the same bills would add up twice.
  const cutsStarted = missions.some((m) => m.kind === "cut_spending" && (m.status !== "completed" || todayMadrid(new Date(m.createdAt)) >= plan.startedOn));

  const last = AGENT_TASKS.finalCheck!;
  const finalCheckDue = due.some((t) => planKey(t.titleKey) === "finalCheck") && isAllowed(data.permissions, last.agent, last.capability);

  for (const [i, task] of due.entries()) {
    const def = AGENT_TASKS[planKey(task.titleKey)];
    if (!def) continue;
    let outcome: AgentTaskOutcome;
    if (due.slice(i + 1).some((t) => t.titleKey === task.titleKey)) outcome = superseded;
    else if (!isAllowed(data.permissions, def.agent, def.capability)) outcome = waiting("permission", { capability: def.capability });
    else outcome = def.run(task.params, { data, plan: plan.result, today, cutsStarted, assumptions: deps.assumptions });

    // The final check asks for the same figure, so it's the one to ask, as long as it's allowed to run.
    if (outcome.result.need === "savings" && planKey(task.titleKey) !== "finalCheck" && finalCheckDue) outcome = superseded;

    // Still waiting for the same thing: nothing to write, and nothing to say again.
    if (outcome.status === "waiting" && task.status === "waiting" && sameResult(outcome.result, task.params.result)) continue;

    let current: PlanTaskRecord | null = task;
    if (outcome.startCuts) {
      // Starting a mission can't be undone, so claim the task first.
      current = await store.updatePlanTask(userId, task, { status: "in_progress", params: task.params });
      if (!current) continue;
      const mission = await startMission(deps, userId, "cut_spending", { targetMonthlyCents: outcome.startCuts.targetMonthlyCents }, "mission_control");
      run.startedMissions.push(mission.id);
    }
    // Everything else is worked out from data, so one conditional write is enough for it to happen once.
    const saved = await store.updatePlanTask(userId, current, { status: outcome.status, params: { ...task.params, result: { ...outcome.result, on: today } } });
    if (!saved) continue;
    run.changed += 1;
    if (outcome === superseded) continue;
    await store.audit(userId, {
      actor: "agent",
      agent: def.agent,
      event: outcome.status === "done" ? "plan.agent_done" : "plan.agent_waiting",
      entityType: "mission",
      entityId: plan.mission.id,
      details: { ...task.params, result: outcome.result, task: task.titleKey },
    });
  }
  return run;
}

/** Ignores when it was stored, and the order of its keys: Postgres doesn't keep it. */
function sameResult(found: JsonObject, stored: unknown): boolean {
  if (typeof stored !== "object" || stored === null) return false;
  const { on: _on, ...before } = stored as JsonObject;
  const sorted = (o: JsonObject) => JSON.stringify(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
  return sorted(found) === sorted(before);
}

/** The plan as it stands today, from the engine's data. */
export async function planToday(deps: EngineDeps, userId: string, data: EngineData): Promise<{ missionId: string; view: PlanView; week: number } | null> {
  const plan = await runningPlan(deps, userId);
  if (!plan) return null;
  const today = todayMadrid(deps.now?.() ?? new Date());
  const tasks = (await deps.store.listPlanTasks(userId, plan.mission.id)).map((t) => ({ ...t, changedOn: todayMadrid(new Date(t.updatedAt)) }));
  const view = planView(plan.startedOn, tasks, { passport: data.passport, documentTypes: data.documentTypes, canUpload: !data.isDemo }, today);
  return { missionId: plan.mission.id, view, week: planWeek(plan.startedOn, today) };
}

/**
 * One message a week in the in-app chat, from week 2 until the plan ends.
 * The message's id comes from the plan and the week, so a second try can't
 * post it again. Nothing leaves the app.
 */
export async function postCheckin(deps: EngineDeps, userId: string): Promise<boolean> {
  const data = await deps.store.loadData(userId);
  if (data.paused) return false;
  const plan = await planToday(deps, userId, data);
  // The week after the last one says it's over, once.
  if (!plan || plan.week < 2 || plan.week > PLAN_WEEKS + 1) return false;
  const m = getMessages(data.locale);
  return deps.store.postChatOnce(userId, `checkin:${plan.missionId}:${plan.week}`, {
    agent: "coordinator",
    body: planSummary(plan.view, m, data.locale),
    card: { type: "open", screen: "plan" },
    missionId: plan.missionId,
  });
}
