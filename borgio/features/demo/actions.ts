"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { LUCIA_DOCUMENTS, LUCIA_PASSPORT } from "@/lib/demo/lucia";
import { formatEUR } from "@/lib/i18n/format";
import { getLocale } from "@/lib/i18n/server";
import { samplePayslipPdf } from "@/lib/pdf/sample-document";
import { clientFingerprint, rateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type DemoState = { status: "idle" } | { status: "error"; code: "rate_limited" | "failed" };

/**
 * One click into demo mode (DECISIONS.md D2). The browser signs in
 * anonymously first — so Supabase Auth rate-limits each visitor by their own
 * IP, not by the server's — and then this action copies the Lucía Martín
 * template into that session and goes to Mission Control.
 */
export async function startDemo(_prev: DemoState): Promise<DemoState> {
  const fp = await clientFingerprint();
  if (!rateLimit(`demo:${fp}`, 6, 60 * 60_000).ok) return { status: "error", code: "rate_limited" };

  const locale = await getLocale();
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user?.is_anonymous) return { status: "error", code: "failed" };

  const { error: rpcError } = await supabase.rpc("start_demo", { p_locale: locale });
  if (rpcError) return { status: "error", code: "failed" };

  try {
    await attachDemoDocuments(data.user.id);
  } catch {
    // The demo works without its sample payslip; the checklist just shows it missing.
  }
  // after(), not a bare promise: on Vercel the function can be frozen as soon
  // as the response is sent, and the clean-up would never finish.
  after(purgeStaleDemos);
  redirect("/app");
}

async function attachDemoDocuments(userId: string) {
  const admin = createAdminClient();
  const { count } = await admin.from("documents").select("id", { count: "exact", head: true }).eq("user_id", userId);
  if (count) return;

  const income = LUCIA_PASSPORT["employment.net_monthly_income"]?.value;
  for (const d of LUCIA_DOCUMENTS) {
    const id = randomUUID();
    const bytes = await samplePayslipPdf({
      name: "Lucía Martín",
      netMonthlyEuros: typeof income === "number" ? formatEUR(income, "es", { decimals: true }) : "—",
      month: "Noviembre",
    });
    const path = `${userId}/${id}-${d.file_name}`;
    const up = await admin.storage.from("documents").upload(path, bytes, { contentType: "application/pdf" });
    if (up.error) throw up.error;
    await admin.from("documents").insert({
      id,
      user_id: userId,
      doc_type: d.doc_type,
      file_name: d.file_name,
      storage_path: path,
      mime_type: "application/pdf",
      size_bytes: bytes.byteLength,
      linked_field: d.linked_field,
    });
  }
}

/** Demo visitors older than a day are deleted: files first, then the user. */
async function purgeStaleDemos() {
  try {
    const admin = createAdminClient();
    const { data: ids } = await admin.rpc("stale_demo_users", { max_age: "24 hours", max_rows: 20 });
    for (const id of (ids as string[] | null) ?? []) {
      const { data: files } = await admin.storage.from("documents").list(id);
      if (files?.length) await admin.storage.from("documents").remove(files.map((f) => `${id}/${f.name}`));
      await admin.auth.admin.deleteUser(id);
    }
  } catch {
    // Housekeeping only; never fail a visitor's demo start over it.
  }
}
