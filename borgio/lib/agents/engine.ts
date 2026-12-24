/**
 * The agent engine. Generic over missions (lib/agents/missions): it creates a
 * mission with all its steps visible up front, then advances it ONE step per
 * tick. Before every step it checks the pause-all switch and the agent's
 * permission; approval steps stop the mission until the user decides. Every
 * action is written to the audit log. Ticks come from the screen the user has
 * open, and once a day from the cron (DECISIONS.md D9, D40).
 */
import { assumptionsFor, DEFAULT_ASSUMPTIONS, type MortgageAssumptions } from "../calculators/assumptions";
import { getMessages } from "../i18n";
import type { Locale } from "../i18n/types";
import { missionDef } from "./missions";
import { phraseApproval, phraseResult, phraseStarted, type Phrased } from "./phrasing";
import { isAllowed } from "./registry";
import type { EngineStore } from "./store";
import type {
  DecisionChannel,
  Effect,
  EngineData,
  JsonObject,
  MissionKind,
  MissionRecord,
  MissionSource,
  StepContext,
  StepRecord,
} from "./types";

/** Turns a scripted message into the text actually posted (an LLM may rephrase it). */
export type Phraser = (p: Phrased & { locale: Locale; purpose: "started" | "result" | "approval" }) => Promise<string>;

export type EngineDeps = {
  store: EngineStore;
  now?: () => Date;
  phrase?: Phraser;
  assumptions?: MortgageAssumptions;
};

export type TickStatus = "advanced" | "waiting" | "paused" | "blocked" | "completed" | "noop" | "not_found" | "failed";
export type TickResult = { status: TickStatus; mission?: MissionRecord };

const scripted: Phraser = async (p) => p.text;
const STALE_RUNNING_MS = 30_000;
const TERMINAL = new Set(["completed", "failed", "cancelled"]);

function deps0(d: EngineDeps) {
  return {
    store: d.store,
    now: d.now ?? (() => new Date()),
    phrase: d.phrase ?? scripted,
    assumptions: d.assumptions ?? DEFAULT_ASSUMPTIONS,
  };
}

function buildContext(mission: MissionRecord, steps: StepRecord[], data: EngineData, assumptions: MortgageAssumptions, now: Date): StepContext {
  const outputs: Record<string, JsonObject> = {};
  for (const s of steps) if (s.output) outputs[s.key] = s.output;
  return { data, inputs: mission.inputs, outputs, assumptions: assumptionsFor(data.passport, assumptions), now };
}

/** Starts a mission: every step is created pending so the whole plan is visible from the start. */
export async function startMission(
  d: EngineDeps,
  userId: string,
  kind: MissionKind,
  inputs: JsonObject,
  source: MissionSource,
): Promise<MissionRecord> {
  const { store, phrase } = deps0(d);
  const def = missionDef(kind);
  const { mission } = await store.insertMission(
    userId,
    { kind, inputs, source },
    def.steps.map((s, idx) => ({ idx, key: s.key, agent: s.agent, kind: s.kind })),
  );
  await store.audit(userId, {
    actor: "agent",
    agent: "coordinator",
    event: "mission.started",
    entityType: "mission",
    entityId: mission.id,
    details: { kind, source },
  });
  const data = await store.loadData(userId);
  const started = phraseStarted(kind, inputs, data.locale);
  await store.postChat(userId, {
    agent: "coordinator",
    body: await phrase({ ...started, locale: data.locale, purpose: "started" }),
    card: { type: "mission", missionId: mission.id, kind },
    missionId: mission.id,
  });
  return mission;
}

async function applyEffects(d: ReturnType<typeof deps0>, userId: string, mission: MissionRecord, step: StepRecord, effects: Effect[]) {
  for (const e of effects) {
    switch (e.type) {
      case "recurring_costs_status":
        if (e.costIds.length) await d.store.setRecurringCostStatus(userId, e.costIds, e.status);
        await d.store.audit(userId, {
          actor: "agent",
          agent: step.agent,
          event: "effect.costs_marked",
          entityType: "mission",
          entityId: mission.id,
          details: { count: e.costIds.length, status: e.status },
        });
        break;
      case "upsert_goal":
        await d.store.upsertGoal(userId, {
          kind: e.kind,
          name: e.name,
          targetCents: e.targetCents,
          monthlyContributionCents: e.monthlyContributionCents,
        });
        await d.store.audit(userId, {
          actor: "agent",
          agent: step.agent,
          event: "effect.goal_saved",
          entityType: "mission",
          entityId: mission.id,
          details: { kind: e.kind, targetCents: e.targetCents, monthlyCents: e.monthlyContributionCents },
        });
        break;
      case "create_tasks":
        if (e.tasks.length) await d.store.insertTasks(userId, mission.id, e.tasks);
        await d.store.audit(userId, {
          actor: "agent",
          agent: step.agent,
          event: "effect.tasks_created",
          entityType: "mission",
          entityId: mission.id,
          details: { count: e.tasks.length },
        });
        break;
      case "audit":
        await d.store.audit(userId, {
          actor: "agent",
          agent: step.agent,
          event: e.event,
          entityType: "mission",
          entityId: mission.id,
          details: e.details ?? {},
        });
        break;
    }
  }
}

async function complete(d: ReturnType<typeof deps0>, userId: string, mission: MissionRecord, steps: StepRecord[], data: EngineData) {
  const def = missionDef(mission.kind);
  const ctx = buildContext(mission, steps, data, d.assumptions, d.now());
  const result = def.summarize(ctx);
  const at = d.now().toISOString();
  await d.store.updateMission(userId, mission.id, { status: "completed", result, completedAt: at });
  await d.store.audit(userId, {
    actor: "agent",
    agent: "coordinator",
    event: "mission.completed",
    entityType: "mission",
    entityId: mission.id,
    details: { kind: mission.kind },
  });
  const p = phraseResult(mission.kind, result, data.locale);
  await d.store.postChat(userId, {
    agent: "coordinator",
    body: await d.phrase({ ...p, locale: data.locale, purpose: "result" }),
    card: { type: "mission", missionId: mission.id, kind: mission.kind },
    missionId: mission.id,
  });
  return { ...mission, status: "completed" as const, result, completedAt: at };
}

/** Advances a mission by one step. Safe to call concurrently: a step is claimed before it runs. */
export async function tick(deps: EngineDeps, userId: string, missionId: string): Promise<TickResult> {
  const d = deps0(deps);
  const mission = await d.store.getMission(userId, missionId);
  if (!mission) return { status: "not_found" };
  if (TERMINAL.has(mission.status)) return { status: mission.status === "completed" ? "completed" : "noop", mission };
  if (mission.status === "waiting_approval") return { status: "waiting", mission };

  const data = await d.store.loadData(userId);
  if (data.paused) return { status: "paused", mission };

  const def = missionDef(mission.kind);
  let steps = await d.store.listSteps(userId, missionId);
  const now = d.now();

  // Recover a step left "running" by a crashed request.
  for (const s of steps) {
    if (s.status === "running" && s.startedAt && now.getTime() - Date.parse(s.startedAt) > STALE_RUNNING_MS) {
      await d.store.transitionStep(userId, s.id, "running", "pending", { startedAt: null });
      s.status = "pending";
    }
  }

  const next = steps.find((s) => s.status === "pending" || s.status === "blocked");
  if (!next) {
    if (steps.some((s) => s.status === "running" || s.status === "waiting_approval")) return { status: "noop", mission };
    return { status: "completed", mission: await complete(d, userId, mission, steps, data) };
  }
  const sdef = def.steps.find((s) => s.key === next.key);
  if (!sdef) {
    await d.store.updateMission(userId, mission.id, { status: "failed" });
    return { status: "failed", mission };
  }

  if (!isAllowed(data.permissions, sdef.agent, sdef.capability)) {
    if (next.status !== "blocked") {
      await d.store.updateStep(userId, next.id, { status: "blocked" });
      await d.store.upsertStepTask(userId, next, "blocked", `steps.${next.key}`);
      await d.store.updateMission(userId, mission.id, { status: "blocked" });
      await d.store.audit(userId, {
        actor: "agent",
        agent: sdef.agent,
        event: "step.blocked",
        entityType: "mission",
        entityId: mission.id,
        details: { step: next.key, capability: sdef.capability },
      });
    }
    return { status: "blocked", mission: { ...mission, status: "blocked" } };
  }

  if (next.status === "blocked") {
    await d.store.transitionStep(userId, next.id, "blocked", "pending");
    await d.store.audit(userId, {
      actor: "agent",
      agent: sdef.agent,
      event: "step.unblocked",
      entityType: "mission",
      entityId: mission.id,
      details: { step: next.key },
    });
  }
  if (mission.status !== "running") await d.store.updateMission(userId, mission.id, { status: "running" });

  const claimed = await d.store.transitionStep(userId, next.id, "pending", "running", { startedAt: now.toISOString() });
  if (!claimed) return { status: "noop", mission };
  await d.store.upsertStepTask(userId, next, "in_progress", `steps.${next.key}`);

  const ctx = buildContext(mission, steps, data, d.assumptions, now);
  let outcome;
  try {
    outcome = sdef.run(ctx);
  } catch (err) {
    await d.store.updateStep(userId, next.id, { status: "failed", finishedAt: d.now().toISOString() });
    await d.store.upsertStepTask(userId, next, "blocked", `steps.${next.key}`);
    await d.store.updateMission(userId, mission.id, { status: "failed" });
    await d.store.audit(userId, {
      actor: "agent",
      agent: sdef.agent,
      event: "step.failed",
      entityType: "mission",
      entityId: mission.id,
      details: { step: next.key, error: err instanceof Error ? err.message.slice(0, 200) : "unknown" },
    });
    return { status: "failed", mission: { ...mission, status: "failed" } };
  }

  if (outcome.approval) {
    const approval = await d.store.insertApproval(userId, {
      missionId: mission.id,
      stepId: next.id,
      agent: sdef.agent,
      action: outcome.approval.action,
      payload: outcome.approval.payload,
    });
    await d.store.updateStep(userId, next.id, { status: "waiting_approval", output: outcome.output, evidence: outcome.evidence ?? [] });
    await d.store.upsertStepTask(userId, next, "waiting", `steps.${next.key}`);
    await d.store.updateMission(userId, mission.id, { status: "waiting_approval" });
    await d.store.audit(userId, {
      actor: "agent",
      agent: sdef.agent,
      event: "approval.requested",
      entityType: "approval",
      entityId: approval.id,
      details: { action: approval.action, mission: mission.id },
    });
    const p = phraseApproval(approval.action, data.locale);
    await d.store.postChat(userId, {
      agent: sdef.agent,
      body: await d.phrase({ ...p, locale: data.locale, purpose: "approval" }),
      card: { type: "approval", approvalId: approval.id, missionId: mission.id, action: approval.action },
      missionId: mission.id,
    });
    return { status: "waiting", mission: { ...mission, status: "waiting_approval" } };
  }

  const finished = d.now().toISOString();
  if (outcome.effects?.length) await applyEffects(d, userId, mission, next, outcome.effects);
  await d.store.updateStep(userId, next.id, {
    status: "done",
    output: outcome.output,
    evidence: outcome.evidence ?? [],
    finishedAt: finished,
  });
  await d.store.upsertStepTask(userId, next, "done", `steps.${next.key}`);
  await d.store.audit(userId, {
    actor: "agent",
    agent: sdef.agent,
    event: "step.completed",
    entityType: "mission",
    entityId: mission.id,
    details: { step: next.key, kind: sdef.kind },
  });

  steps = steps.map((s) => (s.id === next.id ? { ...s, status: "done", output: outcome.output } : s));
  if (outcome.stop) {
    for (const s of steps.filter((x) => x.status === "pending")) {
      await d.store.updateStep(userId, s.id, { status: "skipped" });
      s.status = "skipped";
    }
  }
  if (!steps.some((s) => s.status === "pending" || s.status === "blocked")) {
    return { status: "completed", mission: await complete(d, userId, mission, steps, data) };
  }
  return { status: "advanced", mission };
}

/** Runs ticks until the mission stops advancing (tests, scripted channels). */
export async function runUntilSettled(deps: EngineDeps, userId: string, missionId: string, maxSteps = 30): Promise<TickResult> {
  let last: TickResult = { status: "noop" };
  for (let i = 0; i < maxSteps; i++) {
    last = await tick(deps, userId, missionId);
    if (last.status !== "advanced") return last;
  }
  return last;
}

/**
 * One step for every mission that can move. Returns how many changed, which
 * is what tells an open screen to refresh: stopping on a permission or
 * failing is a change too, the first time.
 */
export async function tickAll(deps: EngineDeps, userId: string): Promise<{ advanced: number; active: number; paused: boolean }> {
  const d = deps0(deps);
  const missions = await d.store.listMissions(userId, ["running", "blocked"]);
  let advanced = 0;
  let paused = false;
  for (const m of missions) {
    const r = await tick(deps, userId, m.id);
    const stopped = r.status === "failed" || (r.status === "blocked" && m.status !== "blocked");
    if (r.status === "advanced" || r.status === "completed" || r.status === "waiting" || stopped) advanced += 1;
    if (r.status === "paused") paused = true;
  }
  return { advanced, active: missions.length, paused };
}

export type DecideResult = { ok: true; mission: MissionRecord | null } | { ok: false; reason: "not_found" | "already_decided" };

/** Records the user's decision on an approval and lets the mission continue. */
export async function decide(
  deps: EngineDeps,
  userId: string,
  approvalId: string,
  decision: "approved" | "rejected",
  via: DecisionChannel,
): Promise<DecideResult> {
  const d = deps0(deps);
  const approval = await d.store.getApproval(userId, approvalId);
  if (!approval) return { ok: false, reason: "not_found" };
  if (approval.status !== "pending") return { ok: false, reason: "already_decided" };
  const at = d.now().toISOString();
  const changed = await d.store.decideApproval(userId, approvalId, decision, via, at);
  if (!changed) return { ok: false, reason: "already_decided" };

  await d.store.audit(userId, {
    actor: "user",
    event: decision === "approved" ? "approval.approved" : "approval.rejected",
    entityType: "approval",
    entityId: approvalId,
    details: { action: approval.action, via },
  });

  let mission: MissionRecord | null = null;
  if (approval.missionId && approval.stepId) {
    mission = await d.store.getMission(userId, approval.missionId);
    const steps = mission ? await d.store.listSteps(userId, mission.id) : [];
    const step = steps.find((s) => s.id === approval.stepId);
    if (step) {
      await d.store.updateStep(userId, step.id, { status: decision, output: { ...(step.output ?? {}), decision }, finishedAt: at });
      await d.store.upsertStepTask(userId, step, "done", `steps.${step.key}`);
    }
    if (mission && mission.status === "waiting_approval") {
      await d.store.updateMission(userId, mission.id, { status: "running" });
      mission = { ...mission, status: "running" };
    }
    const data = await d.store.loadData(userId);
    const m = getMessages(data.locale);
    await d.store.postChat(userId, {
      agent: approval.agent,
      body: decision === "approved" ? m.agentChat.approved : m.agentChat.rejected,
      card: null,
      missionId: approval.missionId,
    });
  }
  return { ok: true, mission };
}
