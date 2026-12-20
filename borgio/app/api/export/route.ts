import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { SupabaseEngineStore } from "@/lib/store/supabase";
import { createClient } from "@/lib/supabase/server";

const TABLES = [
  "profiles",
  "financial_passports",
  "documents",
  "missions",
  "mission_steps",
  "agent_tasks",
  "approvals",
  "audit_log",
  "connected_apps",
  "savings_goals",
  "recurring_costs",
  "chat_messages",
] as const;

/** Everything Borgio holds about the signed-in user, as JSON (GDPR art. 15 and 20). RLS scopes every query. */
export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return new NextResponse("Unauthorized", { status: 401 });
  await new SupabaseEngineStore(viewer.id).audit(viewer.id, { actor: "user", event: "data.exported" });
  const supabase = await createClient();
  const out: Record<string, unknown> = {
    exported_at: new Date().toISOString(),
    account: { id: viewer.id, email: viewer.email, is_demo: viewer.isDemo },
  };
  for (const t of TABLES) {
    const { data } = await supabase.from(t).select("*");
    out[t] = data ?? [];
  }
  return new NextResponse(JSON.stringify(out, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="borgio-mis-datos.json"`,
      "Cache-Control": "no-store",
    },
  });
}
