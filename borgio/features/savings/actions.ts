"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireViewer } from "@/lib/auth";
import { closeBillTodos, isAboutBill, spendingNow } from "@/features/savings/todos";
import { COST_CATEGORIES } from "@/lib/savings/usual-bills";
import { SupabaseEngineStore } from "@/lib/store/supabase";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type SavingsResult = { ok: true } | { ok: false; error: "invalid" | "failed" };

const cents = z.number().int().positive().max(1_000_000_000);

function refresh() {
  revalidatePath("/app", "layout");
}

const costSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: z.enum(COST_CATEGORIES),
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

/** The bills someone confirmed from their statement (D44), all or none. The file itself never gets here. */
export async function addRecurringCosts(input: z.input<typeof costSchema>[]): Promise<SavingsResult> {
  const viewer = await requireViewer("/app/savings/import");
  const p = z.array(costSchema).min(1).max(50).safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase
    .from("recurring_costs")
    .insert(p.data.map((c) => ({ user_id: viewer.id, name: c.name, category: c.category, amount_cents: c.amountCents, frequency: c.frequency, essential: c.essential })));
  if (error) return { ok: false, error: "failed" };
  // They're saved by now: saying otherwise because the log failed would have them added twice.
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, { actor: "user", event: "costs.imported", details: { count: p.data.length } }).catch((e: unknown) => console.error("[audit] costs.imported", e instanceof Error ? e.message : ""));
  refresh();
  return { ok: true };
}

/** Deleting a bill also closes its to-do: there is nothing left to do. */
export async function deleteRecurringCost(id: string): Promise<SavingsResult> {
  const viewer = await requireViewer("/app/savings");
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data: gone, error } = await supabase.from("recurring_costs").delete().eq("id", id).eq("user_id", viewer.id).select("id, name, essential").maybeSingle();
  if (error) return { ok: false, error: "failed" };
  if (gone && !(await closeBillTodos(viewer.id, gone, { dropped: true })).ok) return { ok: false, error: "failed" };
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
  const { data: cost, error } = await supabase
    .from("recurring_costs")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("user_id", viewer.id)
    .neq("status", "cancelled")
    .select("id, name, amount_cents, frequency, essential")
    .maybeSingle();
  if (error) return { ok: false, error: "failed" };
  if (!cost) return { ok: false, error: "invalid" };
  const closed = await closeBillTodos(viewer.id, cost);
  const monthly = cost.frequency === "yearly" ? Math.round(cost.amount_cents / 12) : cost.amount_cents;
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, {
    actor: "user",
    event: "cost.confirmed",
    entityType: "recurring_cost",
    entityId: cost.id,
    details: { name: cost.name, amountCents: monthly },
  });
  refresh();
  return closed.ok ? { ok: true } : { ok: false, error: "failed" };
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
  const { data: before } = await supabase.from("recurring_costs").select("amount_cents").eq("id", p.data.id).eq("user_id", viewer.id).eq("status", "to_cancel").maybeSingle();
  if (!before || p.data.newAmountCents >= before.amount_cents) return { ok: false, error: "invalid" };
  // Only the request that changes the row goes on, so a double tap counts once.
  const { data: cost, error } = await supabase
    .from("recurring_costs")
    .update({ amount_cents: p.data.newAmountCents, status: "active" })
    .eq("id", p.data.id)
    .eq("user_id", viewer.id)
    .eq("status", "to_cancel")
    .eq("amount_cents", before.amount_cents)
    .select("id, name, frequency, essential")
    .maybeSingle();
  if (error) return { ok: false, error: "failed" };
  if (!cost) return { ok: false, error: "invalid" };

  const saved = before.amount_cents - p.data.newAmountCents;
  const monthly = cost.frequency === "yearly" ? Math.round(saved / 12) : saved;
  const closed = await closeBillTodos(viewer.id, cost, { savedMonthlyCents: monthly });
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, {
    actor: "user",
    event: "cost.changed",
    entityType: "recurring_cost",
    entityId: cost.id,
    details: { name: cost.name, amountCents: monthly },
  });
  refresh();
  return closed.ok ? { ok: true } : { ok: false, error: "failed" };
}

/** Closes a to-do that has no bill behind it, such as a cap on variable spending. */
export async function completeTodo(id: string): Promise<SavingsResult> {
  return closeTodo(id, "done");
}

/** The user won't do it after all. Its bill, if any, goes back to normal, and nothing counts as saved. */
export async function dropTodo(id: string): Promise<SavingsResult> {
  return closeTodo(id, "dropped");
}

async function closeTodo(id: string, outcome: "done" | "dropped"): Promise<SavingsResult> {
  const viewer = await requireViewer("/app");
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  const admin = createAdminClient();
  const { data: todo } = await admin.from("agent_tasks").select("title_key, params").eq("id", id).eq("user_id", viewer.id).like("title_key", "cuts.%").neq("status", "done").maybeSingle();
  // To-dos about a bill are finished on the bill, where the amount is known.
  if (!todo || (outcome === "done" && todo.title_key !== "cuts.cap_discretionary")) return { ok: false, error: "invalid" };
  const params = (todo.params ?? {}) as Record<string, string | number | boolean>;

  if (outcome === "dropped") {
    const supabase = await createClient();
    const { data: bills, error } = await supabase.from("recurring_costs").select("id, name").eq("user_id", viewer.id).eq("status", "to_cancel");
    if (error) return { ok: false, error: "failed" };
    const bill = (bills ?? []).find((b) => isAboutBill(params, b));
    if (bill) {
      const { error: billErr } = await supabase.from("recurring_costs").update({ status: "active" }).eq("id", bill.id).eq("user_id", viewer.id).eq("status", "to_cancel");
      if (billErr) return { ok: false, error: "failed" };
    }
  }
  const kept = outcome === "dropped" ? { dropped: true } : await spendingNow(viewer.id, false);
  const { data: closed, error } = await admin
    .from("agent_tasks")
    .update({ status: "done", params: { ...params, ...kept } })
    .eq("id", id)
    .eq("user_id", viewer.id)
    .neq("status", "done")
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: "failed" };
  if (!closed) return { ok: false, error: "invalid" };
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, { actor: "user", event: outcome === "dropped" ? "todo.dropped" : "todo.done", details: { task: todo.title_key } });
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
