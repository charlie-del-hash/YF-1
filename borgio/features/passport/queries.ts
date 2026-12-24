import "server-only";
import { cache } from "react";
import { parsePassportFields } from "@/lib/passport/schema";
import type { DocType, PassportFields } from "@/lib/passport/fields";
import { ownData } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type DocumentRow = {
  id: string;
  docType: DocType;
  fileName: string;
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
  linkedField: string | null;
  createdAt: string;
};

export type GoalRow = {
  id: string;
  kind: "emergency_fund" | "home_deposit" | "custom";
  name: string;
  targetCents: number;
  savedCents: number;
  monthlyContributionCents: number;
};

/** Cached per request: several parts of a page need it. */
export const getPassport = cache(async (userId: string): Promise<PassportFields> => {
  const supabase = await createClient();
  const { data } = await supabase.from("financial_passports").select("fields").eq("user_id", userId).maybeSingle();
  return parsePassportFields(data?.fields ?? {});
});

export const getDocuments = cache(async (): Promise<DocumentRow[]> => {
  const { supabase, userId } = await ownData();
  const { data } = await supabase.from("documents").select("*").eq("user_id", userId).order("created_at", { ascending: false });
  return (data ?? []).map((d) => ({
    id: d.id,
    docType: d.doc_type as DocType,
    fileName: d.file_name,
    storagePath: d.storage_path,
    mimeType: d.mime_type,
    sizeBytes: d.size_bytes,
    linkedField: d.linked_field,
    createdAt: d.created_at,
  }));
});

export async function getGoals(): Promise<GoalRow[]> {
  const { supabase, userId } = await ownData();
  const { data } = await supabase.from("savings_goals").select("*").eq("user_id", userId).order("created_at");
  return (data ?? []).map((g) => ({
    id: g.id,
    kind: g.kind as GoalRow["kind"],
    name: g.name,
    targetCents: g.target_cents,
    savedCents: g.saved_cents,
    monthlyContributionCents: g.monthly_contribution_cents,
  }));
}
