import "server-only";
import type { RecurringCostInput } from "@/lib/calculators/savings";
import { ownData } from "@/lib/auth";

export type CostRow = RecurringCostInput & { source: string };

export async function getRecurringCosts(): Promise<CostRow[]> {
  const { supabase, userId } = await ownData();
  const { data } = await supabase.from("recurring_costs").select("*").eq("user_id", userId).order("essential").order("amount_cents", { ascending: false });
  return (data ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    category: c.category,
    amountCents: c.amount_cents,
    frequency: c.frequency as CostRow["frequency"],
    essential: c.essential,
    status: c.status as CostRow["status"],
    source: c.source,
  }));
}

export async function getConnectedApps(): Promise<Record<string, boolean>> {
  const { supabase, userId } = await ownData();
  const { data } = await supabase.from("connected_apps").select("app_key, preview_enabled").eq("user_id", userId);
  return Object.fromEntries((data ?? []).map((a) => [a.app_key, a.preview_enabled]));
}
