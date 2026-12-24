import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { logServerError } from "@/lib/ops";
import { SupabaseEngineStore } from "@/lib/store/supabase";
import { createClient } from "@/lib/supabase/server";

/** Each table, the column that holds its owner, and a unique column to page by. */
const TABLES = [
  { table: "profiles", owner: "id", key: "id" },
  { table: "financial_passports", owner: "user_id", key: "user_id" },
  { table: "documents", owner: "user_id", key: "id" },
  { table: "missions", owner: "user_id", key: "id" },
  { table: "mission_steps", owner: "user_id", key: "id" },
  { table: "agent_tasks", owner: "user_id", key: "id" },
  { table: "approvals", owner: "user_id", key: "id" },
  { table: "audit_log", owner: "user_id", key: "id" },
  { table: "connected_apps", owner: "user_id", key: "app_key" },
  { table: "savings_goals", owner: "user_id", key: "id" },
  { table: "recurring_costs", owner: "user_id", key: "id" },
  { table: "chat_messages", owner: "user_id", key: "id" },
] as const;

/**
 * Every row of one table that belongs to the user. Supabase caps each
 * response (1,000 rows on a hosted project), so this pages until a page comes
 * back empty, which works whatever the cap is. Any error aborts the export:
 * a file that silently misses rows would be worse than no file.
 */
// The generated types can't follow a table name picked at run time, so this
// generic read takes the untyped client. The rows are only serialised.
async function allRows(supabase: SupabaseClient, spec: (typeof TABLES)[number], userId: string) {
  const rows: unknown[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from(spec.table)
      .select("*")
      .eq(spec.owner, userId)
      .order(spec.key)
      .range(rows.length, rows.length + 999);
    if (error) throw error;
    if (!data.length) return rows;
    rows.push(...data);
  }
}

/**
 * Everything Borgio holds about the signed-in user, as JSON (GDPR art. 15
 * and 20). RLS scopes every query, and each one also filters by the owner,
 * because RLS lets an admin read everyone's rows (DECISIONS.md D30).
 */
export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return new NextResponse("Unauthorized", { status: 401 });
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, { actor: "user", event: "data.exported" });
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const out: Record<string, unknown> = {
    exported_at: new Date().toISOString(),
    account: { id: viewer.id, email: viewer.email, is_demo: viewer.isDemo },
  };
  try {
    for (const spec of TABLES) out[spec.table] = await allRows(supabase, spec, viewer.id);
  } catch (err) {
    await logServerError("route", "/api/export", err);
    return new NextResponse("The export could not be completed. Please try again.", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  return new NextResponse(JSON.stringify(out, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="borgio-mis-datos.json"`,
      "Cache-Control": "no-store",
    },
  });
}
