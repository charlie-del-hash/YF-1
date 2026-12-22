import "server-only";
import { MINUTES_SAVED_BY_STEP } from "@/lib/calculators/assumptions";
import { monthlyAmount } from "@/lib/calculators/savings";
import type { JsonObject } from "@/lib/agents/types";
import { completeness } from "@/lib/passport/completeness";
import type { PassportFields } from "@/lib/passport/fields";
import { ownData } from "@/lib/auth";

export type ValueMetrics = {
  foundMonthlyCents: number;
  approvedMonthlyCents: number;
  confirmedMonthlyCents: number;
  stepsCompleted: number;
  missionsCompleted: number;
  hoursSaved: number;
  passportScore: number;
  passportVerified: number;
};

/**
 * The proof-of-value tracker, derived from rows that already exist rather
 * than a counter anyone could inflate. "Found" is what the Savings agent
 * identified, "approved" what you said yes to, "confirmed" what you have
 * marked as actually cancelled.
 */
export async function valueMetrics(passport: PassportFields): Promise<ValueMetrics> {
  const { supabase, userId } = await ownData();
  const [cuts, steps, missions, costs, changed] = await Promise.all([
    supabase.from("missions").select("result").eq("user_id", userId).eq("kind", "cut_spending").eq("status", "completed"),
    supabase.from("mission_steps").select("kind, status").eq("user_id", userId).in("status", ["done", "approved", "rejected"]),
    supabase.from("missions").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "completed"),
    supabase.from("recurring_costs").select("amount_cents, frequency").eq("user_id", userId).eq("status", "cancelled"),
    supabase.from("agent_tasks").select("params").eq("user_id", userId).like("title_key", "cuts.%").eq("status", "done"),
  ]);
  let found = 0;
  let approved = 0;
  for (const c of cuts.data ?? []) {
    const r = (c.result ?? {}) as JsonObject;
    const total = typeof r.totalMonthlyCents === "number" ? r.totalMonthlyCents : 0;
    found = Math.max(found, total);
    if (r.applied === true) approved = Math.max(approved, total);
  }
  const minutes = (steps.data ?? []).reduce((s, st) => s + (st.status === "done" ? (MINUTES_SAVED_BY_STEP[st.kind] ?? 0) : 0), 0);
  // Cancelled bills in full, plus what the user says they now pay less on the ones they changed.
  const cancelled = (costs.data ?? []).reduce(
    (s, c) => s + monthlyAmount({ amountCents: c.amount_cents, frequency: c.frequency as "monthly" | "yearly" }),
    0,
  );
  const lowered = (changed.data ?? []).reduce((s, t) => {
    const saved = ((t.params ?? {}) as JsonObject).saved;
    return s + (typeof saved === "number" ? saved : 0);
  }, 0);
  const confirmed = cancelled + lowered;
  const comp = completeness(passport);
  return {
    foundMonthlyCents: found,
    approvedMonthlyCents: approved,
    confirmedMonthlyCents: confirmed,
    stepsCompleted: (steps.data ?? []).length,
    missionsCompleted: missions.count ?? 0,
    hoursSaved: Math.round((minutes / 60) * 10) / 10,
    passportScore: comp.score,
    passportVerified: comp.verifiedScore,
  };
}
