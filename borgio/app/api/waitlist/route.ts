import { NextResponse, type NextRequest } from "next/server";
import { waitlistSchema } from "@/lib/schemas/waitlist";
import { clientFingerprint, rateLimit } from "@/lib/rate-limit";
import { logServerError } from "@/lib/ops";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Early-access capture. Public, so: validated, honeypotted, rate-limited, and
 * written with the service role (there is no API policy that lets anyone
 * insert into `waitlist` directly).
 */
export async function POST(request: NextRequest) {
  const fp = await clientFingerprint();
  const rl = await rateLimit(`waitlist:${fp}`, 5, 60 * 60_000);
  if (!rl.ok) {
    return NextResponse.json({ ok: false, error: "rate_limited" }, { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });
  }
  const parsed = waitlistSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: "invalid" }, { status: 400 });

  const { email, locale, source } = parsed.data;
  const admin = createAdminClient();
  const { error } = await admin.from("waitlist").insert({ email, locale, source, ip_hash: fp });
  // A duplicate email is a success from the visitor's point of view, and saying
  // otherwise would reveal who is already on the list.
  if (error && error.code !== "23505") {
    await logServerError("route", "/api/waitlist", error.message);
    return NextResponse.json({ ok: false, error: "failed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
