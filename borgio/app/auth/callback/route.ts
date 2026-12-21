import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * Landing for magic links (default Supabase template, PKCE `?code=`) and OAuth
 * (Google): exchanges the code for a session. Also accepts an arrival without
 * a code when the visitor already has a session — what happens when the
 * custom token-hash template has just signed them in via /auth/confirm.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeNext(searchParams.get("next"), origin);
  const fail = () => NextResponse.redirect(new URL("/login?error=link", origin));
  if (searchParams.get("error") || searchParams.get("error_code")) return fail();

  const supabase = await createClient();
  const code = searchParams.get("code");
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    return error ? fail() : NextResponse.redirect(new URL(next, origin));
  }
  const { data } = await supabase.auth.getUser();
  return data.user ? NextResponse.redirect(new URL(next, origin)) : fail();
}
