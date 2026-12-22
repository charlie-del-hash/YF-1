import "server-only";
import type { Json } from "@/lib/supabase/database.types";
import { numberField } from "@/lib/passport/fields";
import { parsePassportFields } from "@/lib/passport/schema";
import { spendingField } from "@/lib/savings/approved-cuts";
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
 *
 * A cut that was made keeps the spending figure of that moment: once the user
 * changes that figure, the cut is in it and stops being added on top (D43).
 */
export async function closeBillTodos(userId: string, bill: CutBill & { essential: boolean }, outcome: { savedMonthlyCents?: number; dropped?: boolean } = {}): Promise<{ ok: boolean }> {
  const admin = createAdminClient();
  const { data, error } = await admin.from("agent_tasks").select("id, params").eq("user_id", userId).like("title_key", "cuts.%").neq("status", "done").order("created_at");
  if (error) return { ok: false };
  const mine = (data ?? []).map((t) => ({ id: t.id, params: (t.params ?? {}) as Todo["params"] })).filter((t) => isAboutBill(t.params, bill));
  if (mine.length === 0) return { ok: true };
  const kept = outcome.dropped ? {} : await spendingNow(userId, bill.essential);
  for (const [i, t] of mine.entries()) {
    const params = { ...t.params, ...(outcome.dropped && { dropped: true }), ...kept, ...(i === 0 && outcome.savedMonthlyCents !== undefined && { saved: outcome.savedMonthlyCents }) };
    const { error: updErr } = await admin.from("agent_tasks").update({ status: "done", params }).eq("id", t.id).eq("user_id", userId);
    if (updErr) return { ok: false };
  }
  return { ok: true };
}

/**
 * The Passport's essential or variable spending right now, to keep in a to-do
 * that's being closed: null if they haven't given it. Nothing is kept if it
 * can't be read, since "no figure" would later pass for a change.
 */
export async function spendingNow(userId: string, essential: boolean): Promise<{ spendingWas?: number | null }> {
  const { data, error } = await createAdminClient().from("financial_passports").select("fields").eq("user_id", userId).maybeSingle();
  if (error) return {};
  return { spendingWas: numberField(parsePassportFields(data?.fields ?? {}), spendingField(essential)) ?? null };
}
