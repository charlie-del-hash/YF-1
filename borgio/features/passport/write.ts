import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayMadrid } from "@/lib/i18n/format";
import type { FieldSource, FieldValue, PassportFieldKey, PassportFieldRecord } from "@/lib/passport/fields";
import type { Database, Json } from "@/lib/supabase/database.types";

/**
 * Writes one self-reported field as the user (RLS + the provenance trigger
 * apply). Creates the passport row on first write.
 */
export async function setSelfReportedField(
  supabase: SupabaseClient<Database>,
  userId: string,
  key: PassportFieldKey,
  value: FieldValue,
  source: Extract<FieldSource, "onboarding" | "manual">,
): Promise<boolean> {
  const rec: PassportFieldRecord = { value, source, as_of: todayMadrid(), confidence: "self_reported" };
  const { data: existing } = await supabase.from("financial_passports").select("fields").eq("user_id", userId).maybeSingle();
  if (!existing) {
    const { error } = await supabase.from("financial_passports").insert({ user_id: userId, fields: { [key]: rec } });
    return !error;
  }
  const fields = { ...((existing.fields as Record<string, Json>) ?? {}), [key]: rec } as NonNullable<Json>;
  const { error } = await supabase.from("financial_passports").update({ fields }).eq("user_id", userId);
  return !error;
}
