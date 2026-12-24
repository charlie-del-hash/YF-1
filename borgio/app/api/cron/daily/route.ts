import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runDailyAgentWork } from "@/lib/plan/daily";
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
 * What happens every day with nobody in front of the screen, called by Vercel
 * Cron (`vercel.json`), which sends `Authorization: Bearer $CRON_SECRET`
 * (DECISIONS.md D36, D40): agents go on with missions and plans, then
 * housekeeping deletes demo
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
  // Demo visitors to delete can wait a day; someone's plan shouldn't.
  const agents = await runDailyAgentWork({ budgetMs: 25_000 });
  const demos = await purgeStaleDemos({ batch: 50, budgetMs: Math.max(5_000, 40_000 - (Date.now() - started)) });
  const { data: swept, error } = await createAdminClient().rpc("ops_sweep");
  if (error) await logServerError("cron", "/api/cron/daily", error.message);
  return NextResponse.json(
    { ok: !error, agents, demosDeleted: demos.deleted, swept: swept ?? null, ms: Date.now() - started },
    { headers: { "Cache-Control": "no-store" } },
  );
}
