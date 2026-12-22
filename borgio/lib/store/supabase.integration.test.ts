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

  it("stops counting a cut the user approved and then dropped", async () => {
    const store = new SupabaseEngineStore(userId);
    const admin = createAdminClient();
    const bill = { user_id: userId, category: "streaming", frequency: "monthly", essential: false, source: "self_reported" };
    expect((await admin.from("recurring_costs").insert([{ ...bill, name: "Uno", amount_cents: 1_800 }, { ...bill, name: "Dos", amount_cents: 1_100 }])).error).toBeNull();
    const m = await startMission({ store }, userId, "cut_spending", { targetMonthlyCents: 1_000 }, "chat");
    const waiting = await runUntilSettled({ store }, userId, m.id);
    expect(waiting.status).toBe("waiting");
    const { data: approval } = await admin.from("approvals").select("id").eq("mission_id", m.id).single();
    await decide({ store }, userId, approval!.id, "approved", "chat");
    await runUntilSettled({ store }, userId, m.id);
    // They haven't said what they spend, so the surplus takes it as 0 €: there's nothing to lower.
    expect((await store.loadData(userId)).approvedCutsMonthlyCents).toBe(0);
    const { data: passport } = await admin.from("financial_passports").select("fields").eq("user_id", userId).single();
    const spending = async (value: number, day: string) => {
      const fields = { ...(passport!.fields as object), "expenses.discretionary_monthly": { value, source: "manual", as_of: day, confidence: "self_reported" } };
      expect((await admin.from("financial_passports").update({ fields }).eq("user_id", userId)).error).toBeNull();
      return (await store.loadData(userId)).approvedCutsMonthlyCents;
    };
    expect(await spending(50_000, "2026-01-15")).toBe(1_100);

    const { data: todo } = await admin.from("agent_tasks").select("id, params").eq("mission_id", m.id).like("title_key", "cuts.%").single();
    expect(todo!.params).toMatchObject({ name: "Dos", costId: expect.any(String), essential: false });
    const close = async (extra: object) => expect((await admin.from("agent_tasks").update({ status: "done", params: { ...(todo!.params as object), ...extra } }).eq("id", todo!.id)).error).toBeNull();
    // Done today, for less than planned, with a figure from before: what was saved is still on top.
    await close({ saved: 700, spendingWas: 50_000 });
    expect(await spending(50_000, "2026-01-15")).toBe(700);
    // With a figure changed since, or a newer one, it's already in it.
    expect(await spending(49_300, "2026-01-15")).toBe(0);
    expect(await spending(50_000, "2099-01-15")).toBe(0);
    await spending(50_000, "2026-01-15");

    await close({ dropped: true });
    expect((await store.loadData(userId)).approvedCutsMonthlyCents).toBe(0);
  });

  it("lets only one of two runs write a plan task, and posts a weekly message once", async () => {
    const store = new SupabaseEngineStore(userId);
    const m = await startMission({ store }, userId, "document_collection", {}, "mission_control");
    await store.insertTasks(userId, m.id, [{ agent: "documents", titleKey: "plan.trackDocs", params: { week: 1, owner: "agent" } }]);
    // The same step run again creates nothing new.
    await store.insertTasks(userId, m.id, [{ agent: "documents", titleKey: "plan.trackDocs", params: { week: 1, owner: "agent" } }]);
    expect(await store.listPlanTasks(userId, m.id)).toHaveLength(1);
    const [task] = await store.listPlanTasks(userId, m.id);
    const write = (by: string) => store.updatePlanTask(userId, task, { status: "done", params: { ...task.params, by } });
    const written = (await Promise.all([write("a"), write("b")])).filter(Boolean);
    expect(written).toHaveLength(1);
    // Whoever holds what was just written can go on.
    expect(await store.updatePlanTask(userId, written[0]!, { status: "waiting", params: {} })).toMatchObject({ status: "waiting", params: {} });

    const msg = { agent: "coordinator" as const, body: "Semana 2", card: null, missionId: m.id };
    const posted = await Promise.all([store.postChatOnce(userId, "checkin:x:2", msg), store.postChatOnce(userId, "checkin:x:2", msg)]);
    expect(posted.sort()).toEqual([false, true]);
    expect(await store.postChatOnce(userId, "checkin:x:3", msg)).toBe(true);
    expect(await new SupabaseEngineStore(otherId).listPlanTasks(otherId, m.id)).toEqual([]);
  });

  it("refuses to work for a different user than it was built for", async () => {
    const store = new SupabaseEngineStore(userId);
    await expect(store.loadData(otherId)).rejects.toThrow();
  });
});
