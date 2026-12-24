"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireViewer } from "@/lib/auth";
import { logServerError } from "@/lib/ops";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type AccountResult = { ok: true } | { ok: false; error: "invalid" | "failed" };

export async function updateDisplayName(name: string): Promise<AccountResult> {
  const viewer = await requireViewer("/app/settings");
  const p = z.string().trim().min(1).max(80).safeParse(name);
  if (!p.success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ display_name: p.data }).eq("id", viewer.id);
  if (error) return { ok: false, error: "failed" };
  revalidatePath("/app", "layout");
  return { ok: true };
}

/**
 * Erasure that actually erases (GDPR art. 17): the user's files in storage
 * first, then the auth user, whose deletion cascades to the profile and every
 * row that references it — passport, documents, missions, steps, tasks,
 * approvals, audit log, goals, costs, apps and chat.
 */
export async function deleteAccount(confirmation: string): Promise<AccountResult> {
  const viewer = await requireViewer("/app/settings");
  if (!["ELIMINAR", "DELETE"].includes(confirmation.trim().toUpperCase())) return { ok: false, error: "invalid" };
  const admin = createAdminClient();
  try {
    for (;;) {
      const { data: files, error } = await admin.storage.from("documents").list(viewer.id, { limit: 100 });
      if (error) throw error;
      if (!files?.length) break;
      const { error: rmErr } = await admin.storage.from("documents").remove(files.map((f) => `${viewer.id}/${f.name}`));
      if (rmErr) throw rmErr;
      if (files.length < 100) break;
    }
    const { error } = await admin.auth.admin.deleteUser(viewer.id);
    if (error) throw error;
  } catch (err) {
    await logServerError("action", "/app/settings: delete account", err);
    return { ok: false, error: "failed" };
  }
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/?deleted=1");
}
