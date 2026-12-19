"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNext } from "@/lib/auth";
import { siteUrl, googleAuthEnabled } from "@/lib/env";
import { clientFingerprint, rateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

export type MagicLinkState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | { status: "error"; code: "invalid_email" | "rate_limited" | "network" | "generic" };

const emailSchema = z.string().trim().toLowerCase().email().max(254);

export async function sendMagicLink(_prev: MagicLinkState, formData: FormData): Promise<MagicLinkState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { status: "error", code: "invalid_email" };
  const email = parsed.data;
  const next = safeNext(String(formData.get("next") ?? "/app"));

  const fp = await clientFingerprint();
  if (!rateLimit(`magic:${fp}`, 8, 10 * 60_000).ok || !rateLimit(`magic:${email}`, 4, 10 * 60_000).ok) {
    return { status: "error", code: "rate_limited" };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${siteUrl()}${next}`, shouldCreateUser: true },
  });
  if (error) {
    if (error.status === 429) return { status: "error", code: "rate_limited" };
    return { status: "error", code: error.status ? "generic" : "network" };
  }
  return { status: "sent", email };
}

export async function signInWithGoogle(formData: FormData) {
  if (!googleAuthEnabled()) redirect("/login");
  const next = safeNext(String(formData.get("next") ?? "/app"));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${siteUrl()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error || !data.url) redirect("/login?error=oauth");
  redirect(data.url);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
