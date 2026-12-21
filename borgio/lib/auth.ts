import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isLocale, type Locale } from "@/lib/i18n/types";

export type Viewer = {
  id: string;
  email: string | null;
  isAnonymous: boolean;
  displayName: string | null;
  locale: Locale;
  role: "user" | "admin";
  isDemo: boolean;
  agentsPaused: boolean;
  agentPermissions: Record<string, Record<string, boolean>>;
  onboardingStep: number;
  onboardingCompleted: boolean;
};

/**
 * The Data Access Layer entry point: verifies the session with Supabase Auth
 * (not just the cookie) and loads the profile. Cached per request.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, locale, role, is_demo, agents_paused, agent_permissions, onboarding_step, onboarding_completed_at")
    .eq("id", user.id)
    .maybeSingle();

  return {
    id: user.id,
    email: user.email ?? null,
    isAnonymous: Boolean(user.is_anonymous),
    displayName: profile?.display_name ?? null,
    locale: isLocale(profile?.locale) ? profile.locale : "es",
    role: profile?.role === "admin" ? "admin" : "user",
    isDemo: Boolean(profile?.is_demo),
    agentsPaused: Boolean(profile?.agents_paused),
    agentPermissions: (profile?.agent_permissions as Viewer["agentPermissions"]) ?? {},
    onboardingStep: profile?.onboarding_step ?? 0,
    onboardingCompleted: Boolean(profile?.onboarding_completed_at),
  };
});

/** For pages and actions that need a signed-in user. */
export async function requireViewer(next = "/app"): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(next)}`);
  return viewer;
}

/**
 * The signed-in user's Supabase client and id, for reading their own data.
 * RLS limits every table to the owner's rows, but it also lets admins read
 * every row (so /admin works). Reads for a user's own screens therefore
 * filter by `userId` as well: an admin's Mission Control, chat and export
 * show only the admin's own data (DECISIONS.md D30). Only app/admin reads
 * across users.
 */
export async function ownData() {
  const viewer = await requireViewer();
  return { supabase: await createClient(), userId: viewer.id };
}

/** For the app area: also sends people who haven't finished onboarding there. */
export async function requireOnboardedViewer(next = "/app"): Promise<Viewer> {
  const viewer = await requireViewer(next);
  if (!viewer.onboardingCompleted) redirect("/onboarding");
  return viewer;
}

/** Admin pages 404 for everyone else: no hint that the screen exists. */
export async function requireAdmin(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") notFound();
  return viewer;
}

/**
 * Magic links redirect through /auth/callback (so the default Supabase email
 * template's ?code= is exchanged). When a link instead arrives at
 * /auth/confirm (the custom token-hash template), that callback path is the
 * `next`; unwrap it so confirm goes straight to the real destination.
 */
export function unwrapCallbackNext(path: string): string {
  if (!path.startsWith("/auth/callback")) return path;
  const inner = new URL(path, "http://x").searchParams.get("next");
  const unwrapped = safeNext(inner);
  return unwrapped.startsWith("/auth/") ? "/app" : unwrapped;
}

/** Only same-origin relative paths; anything else becomes /app. */
export function safeNext(raw: string | null | undefined, siteOrigin?: string): string {
  if (!raw) return "/app";
  let path = raw;
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      if (siteOrigin && u.origin !== siteOrigin) return "/app";
      path = `${u.pathname}${u.search}`;
    } catch {
      return "/app";
    }
  }
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return "/app";
  return path;
}
