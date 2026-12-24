"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireViewer } from "@/lib/auth";
import { todayMadrid } from "@/lib/i18n/format";
import { ALLOWED_DOCUMENT_MIME, MAX_DOCUMENT_BYTES } from "@/lib/schemas/documents";
import { DOC_TYPES, PASSPORT_FIELDS, isPassportFieldKey, type PassportFieldRecord } from "@/lib/passport/fields";
import { fieldUpdateSchema, parsePassportFields } from "@/lib/passport/schema";
import { SupabaseEngineStore } from "@/lib/store/supabase";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { setSelfReportedField } from "./write";

export type PassportActionResult = { ok: true } | { ok: false; error: "invalid" | "failed" | "not_found" };

function refresh() {
  revalidatePath("/app", "layout");
}

/** A user edit: always becomes self-reported (the trigger refuses anything else). */
export async function updatePassportField(input: { key: string; value: unknown }): Promise<PassportActionResult> {
  const viewer = await requireViewer("/app/passport");
  const parsed = fieldUpdateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  if (!(await setSelfReportedField(supabase, viewer.id, parsed.data.key, parsed.data.value, "manual"))) return { ok: false, error: "failed" };
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, { actor: "user", event: "passport.updated", details: { field: parsed.data.key } });
  refresh();
  return { ok: true };
}

const documentSchema = z.object({
  docType: z.enum(DOC_TYPES),
  storagePath: z.string().min(40).max(400),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.enum(ALLOWED_DOCUMENT_MIME),
  sizeBytes: z.number().int().min(1).max(MAX_DOCUMENT_BYTES),
});

/** Records a file the browser just uploaded to the user's own storage folder. */
export async function registerDocument(input: z.input<typeof documentSchema>): Promise<PassportActionResult> {
  const viewer = await requireViewer("/app/passport");
  // Demo (anonymous) sessions can't upload (DECISIONS.md D27); RLS refuses it too.
  if (viewer.isAnonymous) return { ok: false, error: "invalid" };
  const parsed = documentSchema.safeParse(input);
  if (!parsed.success || !parsed.data.storagePath.startsWith(`${viewer.id}/`)) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.from("documents").insert({
    user_id: viewer.id,
    doc_type: parsed.data.docType,
    file_name: parsed.data.fileName,
    storage_path: parsed.data.storagePath,
    mime_type: parsed.data.mimeType,
    size_bytes: parsed.data.sizeBytes,
  });
  if (error) return { ok: false, error: "failed" };
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, { actor: "user", event: "document.uploaded", details: { doc: parsed.data.docType } });
  refresh();
  return { ok: true };
}

export async function deleteDocument(id: string): Promise<PassportActionResult> {
  const viewer = await requireViewer("/app/passport");
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data: doc } = await supabase.from("documents").select("*").eq("id", id).eq("user_id", viewer.id).maybeSingle();
  if (!doc || doc.user_id !== viewer.id) return { ok: false, error: "not_found" };
  await supabase.storage.from("documents").remove([doc.storage_path]);
  const { error } = await supabase.from("documents").delete().eq("id", id).eq("user_id", viewer.id);
  if (error) return { ok: false, error: "failed" };

  // A field verified with this document is no longer verified by it.
  const admin = createAdminClient();
  const { data: pp } = await admin.from("financial_passports").select("fields").eq("user_id", viewer.id).maybeSingle();
  const fields = parsePassportFields(pp?.fields ?? {});
  let changed = false;
  for (const [k, rec] of Object.entries(fields)) {
    if (rec?.document_id === id) {
      fields[k as keyof typeof fields] = { value: rec.value, source: "manual", as_of: rec.as_of, confidence: "self_reported" };
      changed = true;
    }
  }
  if (changed) await admin.from("financial_passports").update({ fields }).eq("user_id", viewer.id);
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, { actor: "user", event: "document.deleted", details: { doc: doc.doc_type } });
  refresh();
  return { ok: true };
}

/**
 * Marks a field document-verified, on the user's confirmation that the
 * attached document of the matching type shows that value (DECISIONS.md D19).
 * Runs with the service role because the provenance trigger rightly refuses
 * this from the API.
 */
export async function verifyFieldWithDocument(input: { field: string; documentId: string }): Promise<PassportActionResult> {
  const viewer = await requireViewer("/app/passport");
  if (!isPassportFieldKey(input.field) || !z.string().uuid().safeParse(input.documentId).success) return { ok: false, error: "invalid" };
  const def = PASSPORT_FIELDS[input.field];
  if (!("verifiedBy" in def) || !def.verifiedBy) return { ok: false, error: "invalid" };

  const supabase = await createClient();
  const { data: doc } = await supabase.from("documents").select("id, doc_type, user_id").eq("id", input.documentId).eq("user_id", viewer.id).maybeSingle();
  if (!doc || doc.user_id !== viewer.id || doc.doc_type !== def.verifiedBy) return { ok: false, error: "invalid" };

  const admin = createAdminClient();
  const { data: pp } = await admin.from("financial_passports").select("fields").eq("user_id", viewer.id).maybeSingle();
  const fields = parsePassportFields(pp?.fields ?? {});
  const current = fields[input.field];
  if (!current) return { ok: false, error: "invalid" };
  const verified: PassportFieldRecord = { value: current.value, source: "document", as_of: todayMadrid(), confidence: "document_verified", document_id: doc.id };
  fields[input.field] = verified;
  const { error } = await admin.from("financial_passports").update({ fields }).eq("user_id", viewer.id);
  if (error) return { ok: false, error: "failed" };
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, { actor: "user", event: "passport.verified", details: { field: input.field, doc: doc.doc_type } });
  refresh();
  return { ok: true };
}
