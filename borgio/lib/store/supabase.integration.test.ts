/**
 * Runs real missions through the Supabase store against the LOCAL stack.
 * Skipped unless SUPABASE_SECRET_KEY is set (pnpm test:integration loads .env.local).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decide, runUntilSettled, startMission } from "@/lib/agents/engine";
import { createAdminClient } from "@/lib/supabase/admin";
import { SupabaseEngineStore } from "./supabase";

const enabled = Boolean(process.env.SUPABASE_SECRET_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL?.includes("127.0.0.1"));

describe.skipIf(!enabled)("SupabaseEngineStore (local stack)", () => {
  let userId = "";
  let otherId = "";

  beforeAll(async () => {
    const admin = createAdminClient();
    const mk = async (tag: string) => {
      const { data, error } = await admin.auth.admin.createUser({ email: `${tag}-${Date.now()}@it.borgio.test`, email_confirm: true });
      if (error) throw error;
      return data.user.id;
    };
    userId = await mk("it-a");
    otherId = await mk("it-b");
    await admin.from("financial_passports").insert({
      user_id: userId,
      fields: {
        "employment.net_monthly_income": { value: 265000, source: "document", as_of: "2026-12-01", confidence: "document_verified" },
        "accounts.liquid_savings": { value: 6450000, source: "manual", as_of: "2026-12-01", confidence: "self_reported" },
        "debts.monthly_payments": { value: 18000, source: "manual", as_of: "2026-12-01", confidence: "self_reported" },
        "personal.age": { value: 34, source: "manual", as_of: "2026-12-01", confidence: "self_reported" },
      },
    });
  });

  afterAll(async () => {
    const admin = createAdminClient();
    for (const id of [userId, otherId]) if (id) await admin.auth.admin.deleteUser(id);
  });

  it("answers the €220,000 question and records everything", async () => {
    const deps = { store: new SupabaseEngineStore(userId) };
    const m = await startMission(deps, userId, "home_affordability", { priceCents: 22_000_000 }, "chat");
    expect((await runUntilSettled(deps, userId, m.id)).status).toBe("completed");

    const admin = createAdminClient();
    const { data: mission } = await admin.from("missions").select("status, result").eq("id", m.id).single();
    expect(mission?.status).toBe("completed");
    expect(mission?.result).toMatchObject({ verdict: "not_yet", cashGapCents: 150_000 });

    const { data: audit } = await admin.from("audit_log").select("event").eq("user_id", userId).order("id");
    expect(audit?.map((a) => a.event)).toEqual(["mission.started", ...Array(5).fill("step.completed"), "mission.completed"]);
    const { count: chat } = await admin.from("chat_messages").select("id", { count: "exact", head: true }).eq("user_id", userId);
    expect(chat).toBe(2);
  });

  it("decides approvals atomically, once", async () => {
    const deps = { store: new SupabaseEngineStore(userId) };
    const m = await startMission(deps, userId, "share_passport", {}, "mission_control");
    expect((await runUntilSettled(deps, userId, m.id)).status).toBe("waiting");
    const admin = createAdminClient();
    const { data: approval } = await admin.from("approvals").select("id").eq("mission_id", m.id).single();
    const [a, b] = await Promise.all([
      decide(deps, userId, approval!.id, "approved", "mission_control"),
      decide(deps, userId, approval!.id, "rejected", "mission_control"),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
  });

  it("refuses to work for a different user than it was built for", async () => {
    const store = new SupabaseEngineStore(userId);
    await expect(store.loadData(otherId)).rejects.toThrow();
  });
});
