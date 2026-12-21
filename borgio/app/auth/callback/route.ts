import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/auth";
import { logServerError } from "@/lib/ops";
import { createClient } from "@/lib/supabase/server";

type Failure = "rejected" | "other_browser" | "too_late" | "exchange" | "no_code";

const LOGIN_ERROR: Record<Failure, string> = {
  rejected: "link",
  other_browser: "link_browser",
  too_late: "link_late",
  exchange: "link",
  no_code: "link",
};

/**
 * Landing for magic links (default Supabase template, PKCE `?code=`) and OAuth
 * (Google): exchanges the code for a session. Also accepts an arrival without
 * a code when the visitor already has a session — what happens when the
 * custom token-hash template has just signed them in via /auth/confirm.
 *
 * With the default template the code can only be exchanged in the browser
 * that asked for the link, because the PKCE verifier lives in its cookies.
 * Opened anywhere else (a private window, another browser, the phone), it
 * gets a message that says so instead of "expired" (DECISIONS.md D33). A new
 * account's first link (a sign-up confirmation) has to be opened within a
 * few minutes of asking: later, Supabase confirms the email but refuses the
 * exchange (`flow_state_expired`), and the message says to ask again. If
 * this browser is already signed in (a link opened twice), it just carries
 * on. Why a link failed is logged; the code itself never is.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeNext(searchParams.get("next"), origin);
  const supabase = await createClient();
  const proceed = () => NextResponse.redirect(new URL(next, origin));
  const fail = async (reason: Failure, detail?: string | null) => {
    const { data } = await supabase.auth.getUser();
    if (data.user) return proceed();
    const safeDetail = detail?.replace(/[^\w.-]/g, "").slice(0, 60);
    await logServerError("auth_link", "/auth/callback", `sign-in link failed: ${reason}${safeDetail ? ` (${safeDetail})` : ""}`);
    return NextResponse.redirect(new URL(`/login?error=${LOGIN_ERROR[reason]}`, origin));
  };

  const rejected = searchParams.get("error_code") ?? searchParams.get("error");
  if (rejected) return fail("rejected", rejected);

  const code = searchParams.get("code");
  if (!code) return fail("no_code");
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (!error) return proceed();
  const reason: Failure =
    error.code === "pkce_code_verifier_not_found" ? "other_browser" : error.code === "flow_state_expired" ? "too_late" : "exchange";
  return fail(reason, error.code ?? error.name);
}
