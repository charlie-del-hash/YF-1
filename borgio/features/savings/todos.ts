import "server-only";
import type { Json } from "@/lib/supabase/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

type Todo = { id: string; params: Record<string, Json | undefined> };
export type CutBill = { id: string; name: string };

/**
 * Whether a to-do from an approved cut is about this bill. To-dos made before
 * `costId` was stored only have the bill's name.
 */
export function isAboutBill(params: Record<string, unknown>, bill: CutBill): boolean {
  return typeof params.costId === "string" ? params.costId === bill.id : params.name === bill.name;
}

/**
 * Closes the open to-dos about a bill. `savedMonthlyCents`, for a bill whose
 * price went down, is written to one of them only, so the same saving never
 * counts twice. Agent tasks are written only by the server (D3).
 */
export async function closeBillTodos(userId: string, bill: CutBill, outcome: { savedMonthlyCents?: number; dropped?: boolean } = {}): Promise<{ ok: boolean }> {
  const admin = createAdminClient();
  const { data, error } = await admin.from("agent_tasks").select("id, params").eq("user_id", userId).like("title_key", "cuts.%").neq("status", "done").order("created_at");
  if (error) return { ok: false };
  const mine = (data ?? []).map((t) => ({ id: t.id, params: (t.params ?? {}) as Todo["params"] })).filter((t) => isAboutBill(t.params, bill));
  for (const [i, t] of mine.entries()) {
    const params = { ...t.params, ...(outcome.dropped && { dropped: true }), ...(i === 0 && outcome.savedMonthlyCents !== undefined && { saved: outcome.savedMonthlyCents }) };
    const { error: updErr } = await admin.from("agent_tasks").update({ status: "done", params }).eq("id", t.id).eq("user_id", userId);
    if (updErr) return { ok: false };
  }
  return { ok: true };
}
