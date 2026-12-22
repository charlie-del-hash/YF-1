import "server-only";
import { getDocuments, getPassport } from "@/features/passport/queries";
import type { AgentId, JsonObject } from "@/lib/agents/types";
import { ownData, requireViewer } from "@/lib/auth";
import { todayMadrid } from "@/lib/i18n/format";
import { planView, type PlanView, type StoredPlanTask } from "@/lib/plan/state";

export type CurrentPlan = { missionId: string; view: PlanView };

/**
 * The user's 90-day plan as it stands today, or null. The latest approved
 * plan is the current one; earlier ones are superseded. Plans approved before
 * tasks had owners (2026-12-22) have no user tasks to follow, so they keep
 * their static view on the mission page.
 */
export async function currentPlan(): Promise<CurrentPlan | null> {
  const { supabase, userId } = await ownData();
  const { data: mission } = await supabase
    .from("missions")
    .select("id, result")
    .eq("user_id", userId)
    .eq("kind", "mortgage_ready_90")
    .eq("status", "completed")
    .eq("result->>activated", "true")
    .order("completed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const startedOn = ((mission?.result ?? {}) as JsonObject).startedOn;
  if (!mission || typeof startedOn !== "string") return null;

  const [viewer, passport, documents, { data: rows }] = await Promise.all([
    requireViewer(),
    getPassport(userId),
    getDocuments(),
    supabase.from("agent_tasks").select("id, title_key, agent, status, params, updated_at").eq("user_id", userId).eq("mission_id", mission.id).like("title_key", "plan.%").limit(200),
  ]);
  const tasks: StoredPlanTask[] = (rows ?? []).map((t) => ({
    id: t.id,
    titleKey: t.title_key,
    agent: t.agent as AgentId,
    status: t.status as StoredPlanTask["status"],
    params: (t.params ?? {}) as Record<string, unknown>,
    changedOn: todayMadrid(new Date(t.updated_at)),
  }));
  const facts = { passport, documentTypes: documents.map((d) => d.docType), canUpload: !viewer.isAnonymous };
  return { missionId: mission.id, view: planView(startedOn, tasks, facts, todayMadrid()) };
}
