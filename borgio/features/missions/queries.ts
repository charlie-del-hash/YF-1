import "server-only";
import type { ApprovalRecord, JsonObject, MissionRecord, StepRecord } from "@/lib/agents/types";
import { toApproval, toMission, toStep } from "@/lib/store/supabase";
import { ownData } from "@/lib/auth";

export type MissionWithSteps = MissionRecord & { steps: StepRecord[]; approvals: ApprovalRecord[] };

/** Reads go through the user's own client (RLS) and filter by owner too (D30). */
export async function listMissions(opts: { limit?: number; kinds?: string[]; statuses?: string[] } = {}): Promise<MissionWithSteps[]> {
  const { supabase, userId } = await ownData();
  let q = supabase.from("missions").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(opts.limit ?? 20);
  if (opts.kinds?.length) q = q.in("kind", opts.kinds);
  if (opts.statuses?.length) q = q.in("status", opts.statuses);
  const { data: missions } = await q;
  if (!missions?.length) return [];
  const ids = missions.map((m) => m.id);
  const [{ data: steps }, { data: approvals }] = await Promise.all([
    supabase.from("mission_steps").select("*").eq("user_id", userId).in("mission_id", ids).order("idx"),
    supabase.from("approvals").select("*").eq("user_id", userId).in("mission_id", ids),
  ]);
  return missions.map((m) => ({
    ...toMission(m),
    steps: (steps ?? []).filter((s) => s.mission_id === m.id).map(toStep),
    approvals: (approvals ?? []).filter((a) => a.mission_id === m.id).map(toApproval),
  }));
}

export async function getMission(id: string): Promise<MissionWithSteps | null> {
  const { supabase, userId } = await ownData();
  const { data: m } = await supabase.from("missions").select("*").eq("id", id).eq("user_id", userId).maybeSingle();
  if (!m) return null;
  const [{ data: steps }, { data: approvals }] = await Promise.all([
    supabase.from("mission_steps").select("*").eq("user_id", userId).eq("mission_id", id).order("idx"),
    supabase.from("approvals").select("*").eq("user_id", userId).eq("mission_id", id),
  ]);
  return { ...toMission(m), steps: (steps ?? []).map(toStep), approvals: (approvals ?? []).map(toApproval) };
}

export async function hasActiveMissions(): Promise<boolean> {
  const { supabase, userId } = await ownData();
  const { count } = await supabase.from("missions").select("id", { count: "exact", head: true }).eq("user_id", userId).in("status", ["running", "blocked"]);
  return (count ?? 0) > 0;
}

export async function pendingApprovals(): Promise<ApprovalRecord[]> {
  const { supabase, userId } = await ownData();
  const { data } = await supabase.from("approvals").select("*").eq("user_id", userId).eq("status", "pending").order("created_at", { ascending: false });
  return (data ?? []).map(toApproval);
}

export type TaskRow = {
  id: string;
  agent: string;
  missionId: string | null;
  titleKey: string;
  params: Record<string, unknown>;
  status: "queued" | "in_progress" | "waiting" | "done" | "blocked";
  updatedAt: string;
};

/**
 * How the latest 90-day plan and spending review ended, however many missions
 * came after. A plan that stopped for lack of data doesn't count.
 */
export async function latestOutcomes(): Promise<{ plan: "none" | "active" | "declined"; cutsReviewed: boolean }> {
  const { supabase, userId } = await ownData();
  const done = (kind: string) =>
    supabase.from("missions").select("result").eq("user_id", userId).eq("kind", kind).eq("status", "completed").order("completed_at", { ascending: false }).limit(5);
  const [plans, cuts] = await Promise.all([done("mortgage_ready_90"), done("cut_spending")]);
  const last = (plans.data ?? []).map((x) => (x.result ?? {}) as JsonObject).find((r) => r.status === "ok");
  return { plan: !last ? "none" : last.activated === true ? "active" : "declined", cutsReviewed: (cuts.data ?? []).length > 0 };
}

/**
 * The user's to-dos from approved cuts, without the ones they dropped: those
 * are closed, but nobody did them. Agents' steps are shown in the mission
 * itself, and a plan's tasks in the plan.
 */
export async function listTodos(limit = 60): Promise<TaskRow[]> {
  const { supabase, userId } = await ownData();
  const { data } = await supabase.from("agent_tasks").select("*").eq("user_id", userId).is("step_id", null).like("title_key", "cuts.%").not("params", "cs", '{"dropped":true}').order("updated_at", { ascending: false }).limit(limit);
  return (data ?? []).map((t) => ({
    id: t.id,
    agent: t.agent,
    missionId: t.mission_id,
    titleKey: t.title_key,
    params: (t.params ?? {}) as Record<string, unknown>,
    status: t.status as TaskRow["status"],
    updatedAt: t.updated_at,
  }));
}

export async function listAudit(opts: { limit?: number; before?: number; actor?: "user" | "agent" } = {}) {
  const { supabase, userId } = await ownData();
  let q = supabase.from("audit_log").select("*").eq("user_id", userId).order("id", { ascending: false }).limit(opts.limit ?? 20);
  if (opts.before) q = q.lt("id", opts.before);
  if (opts.actor) q = q.eq("actor", opts.actor);
  const { data } = await q;
  return (data ?? []).map((r) => ({
    id: r.id,
    actor: r.actor as "user" | "agent" | "system",
    agent: r.agent,
    event: r.event,
    entityType: r.entity_type,
    entityId: r.entity_id,
    details: (r.details ?? {}) as import("@/lib/agents/types").JsonObject,
    createdAt: r.created_at,
  }));
}
