import "server-only";
import type { ApprovalRecord, ChatCard } from "@/lib/agents/types";
import { toApproval } from "@/lib/store/supabase";
import { ownData } from "@/lib/auth";
import { listMissions, type MissionWithSteps } from "@/features/missions/queries";

export type ChatMessage = {
  id: string;
  sender: "user" | "agent" | "system";
  agent: string | null;
  body: string;
  card: ChatCard | null;
  missionId: string | null;
  createdAt: string;
};

export async function loadChat(limit = 80) {
  const { supabase, userId } = await ownData();
  const { data } = await supabase.from("chat_messages").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(limit);
  const messages: ChatMessage[] = (data ?? [])
    .reverse()
    .map((r) => ({
      id: r.id,
      sender: r.sender as ChatMessage["sender"],
      agent: r.agent,
      body: r.body,
      card: (r.card ?? null) as ChatCard | null,
      missionId: r.mission_id,
      createdAt: r.created_at,
    }));

  const missionIds = new Set(messages.flatMap((m) => (m.card?.type === "mission" ? [m.card.missionId] : [])));
  const approvalIds = messages.flatMap((m) => (m.card?.type === "approval" ? [m.card.approvalId] : []));
  const missions = new Map<string, MissionWithSteps>();
  if (missionIds.size) for (const mission of await listMissions({ limit: 50 })) if (missionIds.has(mission.id)) missions.set(mission.id, mission);
  const approvals = new Map<string, ApprovalRecord>();
  if (approvalIds.length) {
    const { data: rows } = await supabase.from("approvals").select("*").eq("user_id", userId).in("id", approvalIds);
    for (const r of rows ?? []) approvals.set(r.id, toApproval(r));
  }
  return { messages, missions, approvals };
}
