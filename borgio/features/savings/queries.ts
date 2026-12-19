import "server-only";
import type { RecurringCostInput } from "@/lib/calculators/savings";
import { createClient } from "@/lib/supabase/server";

export type CostRow = RecurringCostInput & { source: string };

export async function getRecurringCosts(): Promise<CostRow[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("recurring_costs").select("*").order("essential").order("amount_cents", { ascending: false });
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
  const supabase = await createClient();
  const { data } = await supabase.from("connected_apps").select("app_key, preview_enabled");
  return Object.fromEntries((data ?? []).map((a) => [a.app_key, a.preview_enabled]));
}
