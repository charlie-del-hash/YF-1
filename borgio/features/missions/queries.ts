import "server-only";
import type { ApprovalRecord, MissionRecord, StepRecord } from "@/lib/agents/types";
import { toApproval, toMission, toStep } from "@/lib/store/supabase";
import { createClient } from "@/lib/supabase/server";

export type MissionWithSteps = MissionRecord & { steps: StepRecord[]; approvals: ApprovalRecord[] };

/** Reads go through the user's own client: RLS decides what comes back. */
export async function listMissions(opts: { limit?: number; kinds?: string[] } = {}): Promise<MissionWithSteps[]> {
  const supabase = await createClient();
  let q = supabase.from("missions").select("*").order("created_at", { ascending: false }).limit(opts.limit ?? 20);
  if (opts.kinds?.length) q = q.in("kind", opts.kinds);
  const { data: missions } = await q;
  if (!missions?.length) return [];
  const ids = missions.map((m) => m.id);
  const [{ data: steps }, { data: approvals }] = await Promise.all([
    supabase.from("mission_steps").select("*").in("mission_id", ids).order("idx"),
    supabase.from("approvals").select("*").in("mission_id", ids),
  ]);
  return missions.map((m) => ({
    ...toMission(m),
    steps: (steps ?? []).filter((s) => s.mission_id === m.id).map(toStep),
    approvals: (approvals ?? []).filter((a) => a.mission_id === m.id).map(toApproval),
  }));
}

export async function getMission(id: string): Promise<MissionWithSteps | null> {
  const supabase = await createClient();
  const { data: m } = await supabase.from("missions").select("*").eq("id", id).maybeSingle();
  if (!m) return null;
  const [{ data: steps }, { data: approvals }] = await Promise.all([
    supabase.from("mission_steps").select("*").eq("mission_id", id).order("idx"),
    supabase.from("approvals").select("*").eq("mission_id", id),
  ]);
  return { ...toMission(m), steps: (steps ?? []).map(toStep), approvals: (approvals ?? []).map(toApproval) };
}

export async function hasActiveMissions(): Promise<boolean> {
  const supabase = await createClient();
  const { count } = await supabase.from("missions").select("id", { count: "exact", head: true }).in("status", ["running", "blocked"]);
  return (count ?? 0) > 0;
}

export async function pendingApprovals(): Promise<ApprovalRecord[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("approvals").select("*").eq("status", "pending").order("created_at", { ascending: false });
  return (data ?? []).map(toApproval);
}
