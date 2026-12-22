"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireViewer } from "@/lib/auth";
import { SupabaseEngineStore } from "@/lib/store/supabase";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type SavingsResult = { ok: true } | { ok: false; error: "invalid" | "failed" };

const CATEGORIES = ["streaming", "music", "software", "gym", "telecom", "utilities", "insurance", "transport", "delivery", "shopping", "loan", "other"] as const;
const cents = z.number().int().positive().max(1_000_000_000);

function refresh() {
  revalidatePath("/app", "layout");
}

const costSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: z.enum(CATEGORIES),
  amountCents: cents,
  frequency: z.enum(["monthly", "yearly"]),
  essential: z.boolean(),
});

export async function addRecurringCost(input: z.input<typeof costSchema>): Promise<SavingsResult> {
  const viewer = await requireViewer("/app/savings");
  const p = costSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.from("recurring_costs").insert({
    user_id: viewer.id,
    name: p.data.name,
    category: p.data.category,
    amount_cents: p.data.amountCents,
    frequency: p.data.frequency,
    essential: p.data.essential,
  });
  if (error) return { ok: false, error: "failed" };
  refresh();
  return { ok: true };
}

export async function deleteRecurringCost(id: string): Promise<SavingsResult> {
  const viewer = await requireViewer("/app/savings");
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.from("recurring_costs").delete().eq("id", id).eq("user_id", viewer.id);
  if (error) return { ok: false, error: "failed" };
  refresh();
  return { ok: true };
}

/**
 * The user says they cancelled a bill themselves. That is what turns "found"
 * into "confirmed" savings in the tracker; the matching to-do is closed.
 */
export async function confirmCancelled(id: string): Promise<SavingsResult> {
  const viewer = await requireViewer("/app/savings");
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data: cost } = await supabase.from("recurring_costs").select("id, name, amount_cents, frequency, status").eq("id", id).eq("user_id", viewer.id).maybeSingle();
  if (!cost || cost.status === "cancelled") return { ok: false, error: "invalid" };
  const { error } = await supabase.from("recurring_costs").update({ status: "cancelled" }).eq("id", id).eq("user_id", viewer.id);
  if (error) return { ok: false, error: "failed" };

  // Agent tasks are written only by the server (D3); close the to-do for this bill.
  const admin = createAdminClient();
  await admin
    .from("agent_tasks")
    .update({ status: "done" })
    .eq("user_id", viewer.id)
    .like("title_key", "cuts.%")
    .eq("params->>name", cost.name)
    .neq("status", "done");
  const monthly = cost.frequency === "yearly" ? Math.round(cost.amount_cents / 12) : cost.amount_cents;
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, {
    actor: "user",
    event: "cost.confirmed",
    entityType: "recurring_cost",
    entityId: cost.id,
    details: { name: cost.name, amountCents: monthly },
  });
  refresh();
  return { ok: true };
}

/**
 * The user renegotiated a bill, or switched to a cheaper one, and says what
 * they pay now. The bill keeps going at the new price, and only the
 * difference counts as confirmed.
 */
export async function confirmChanged(input: { id: string; newAmountCents: number }): Promise<SavingsResult> {
  const viewer = await requireViewer("/app/savings");
  const p = z.object({ id: z.string().uuid(), newAmountCents: cents }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data: cost } = await supabase.from("recurring_costs").select("id, name, amount_cents, frequency, status").eq("id", p.data.id).eq("user_id", viewer.id).maybeSingle();
  if (!cost || cost.status !== "to_cancel" || p.data.newAmountCents >= cost.amount_cents) return { ok: false, error: "invalid" };
  const { error } = await supabase
    .from("recurring_costs")
    .update({ amount_cents: p.data.newAmountCents, status: "active" })
    .eq("id", cost.id)
    .eq("user_id", viewer.id)
    .eq("status", "to_cancel");
  if (error) return { ok: false, error: "failed" };

  const saved = cost.amount_cents - p.data.newAmountCents;
  const monthly = cost.frequency === "yearly" ? Math.round(saved / 12) : saved;
  const admin = createAdminClient();
  const { data: todos } = await admin
    .from("agent_tasks")
    .select("id, params")
    .eq("user_id", viewer.id)
    .like("title_key", "cuts.%")
    .eq("params->>name", cost.name)
    .neq("status", "done");
  for (const t of todos ?? []) {
    await admin
      .from("agent_tasks")
      .update({ status: "done", params: { ...(t.params as Record<string, string | number>), saved: monthly } })
      .eq("id", t.id)
      .eq("user_id", viewer.id);
  }
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, {
    actor: "user",
    event: "cost.changed",
    entityType: "recurring_cost",
    entityId: cost.id,
    details: { name: cost.name, amountCents: monthly },
  });
  refresh();
  return { ok: true };
}

/** Closes a to-do that has no bill behind it, such as a cap on variable spending. */
export async function completeTodo(id: string): Promise<SavingsResult> {
  const viewer = await requireViewer("/app");
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("agent_tasks")
    .update({ status: "done" })
    .eq("id", id)
    .eq("user_id", viewer.id)
    .in("title_key", ["cuts.cap_discretionary"])
    .neq("status", "done")
    .select("title_key, params")
    .maybeSingle();
  if (error) return { ok: false, error: "failed" };
  if (!data) return { ok: false, error: "invalid" };
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, { actor: "user", event: "todo.done", details: { task: data.title_key } });
  refresh();
  return { ok: true };
}

const goalSchema = z.object({
  name: z.string().trim().min(1).max(80),
  targetCents: cents,
  monthlyCents: z.number().int().min(0).max(100_000_000),
});

export async function addGoal(input: z.input<typeof goalSchema>): Promise<SavingsResult> {
  const viewer = await requireViewer("/app/savings");
  const p = goalSchema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("savings_goals")
    .insert({ user_id: viewer.id, kind: "custom", name: p.data.name, target_cents: p.data.targetCents, monthly_contribution_cents: p.data.monthlyCents });
  if (error) return { ok: false, error: "failed" };
  refresh();
  return { ok: true };
}

export async function addToGoal(input: { id: string; amountCents: number }): Promise<SavingsResult> {
  const viewer = await requireViewer("/app/savings");
  const p = z.object({ id: z.string().uuid(), amountCents: cents }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data: goal } = await supabase.from("savings_goals").select("saved_cents").eq("id", p.data.id).eq("user_id", viewer.id).maybeSingle();
  if (!goal) return { ok: false, error: "invalid" };
  const { error } = await supabase
    .from("savings_goals")
    .update({ saved_cents: Math.min(100_000_000_000, goal.saved_cents + p.data.amountCents) })
    .eq("id", p.data.id)
    .eq("user_id", viewer.id);
  if (error) return { ok: false, error: "failed" };
  refresh();
  return { ok: true };
}

/** A preview interest flag only: nothing is ever connected in v1. */
export async function setAppInterest(input: { appKey: string; interested: boolean }): Promise<SavingsResult> {
  const viewer = await requireViewer("/app/connected-apps");
  const p = z.object({ appKey: z.string().regex(/^[a-z0-9_]{2,40}$/), interested: z.boolean() }).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data: existing } = await supabase.from("connected_apps").select("app_key").eq("app_key", p.data.appKey).eq("user_id", viewer.id).maybeSingle();
  const { error } = existing
    ? await supabase.from("connected_apps").update({ preview_enabled: p.data.interested }).eq("app_key", p.data.appKey).eq("user_id", viewer.id)
    : await supabase.from("connected_apps").insert({ user_id: viewer.id, app_key: p.data.appKey, preview_enabled: p.data.interested });
  if (error) return { ok: false, error: "failed" };
  revalidatePath("/app/connected-apps");
  return { ok: true };
}
