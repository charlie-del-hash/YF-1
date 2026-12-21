import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { purgeStaleDemos } from "@/lib/demo/purge";
import { logServerError } from "@/lib/ops";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Daily housekeeping, called by Vercel Cron (`vercel.json`), which sends
 * `Authorization: Bearer $CRON_SECRET` (DECISIONS.md D36): deletes demo
 * visitors older than a day, clears expired rate-limit counters and errors
 * older than 30 days. Touching the database daily also keeps a free Supabase
 * project from being paused for inactivity. Without CRON_SECRET it does
 * nothing.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ ok: false, error: "not_configured" }, { status: 503 });
  if (!sameSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const started = Date.now();
  const demos = await purgeStaleDemos({ batch: 50, budgetMs: 40_000 });
  const { data: swept, error } = await createAdminClient().rpc("ops_sweep");
  if (error) await logServerError("cron", "/api/cron/daily", error.message);
  return NextResponse.json(
    { ok: !error, demosDeleted: demos.deleted, swept: swept ?? null, ms: Date.now() - started },
    { headers: { "Cache-Control": "no-store" } },
  );
}
