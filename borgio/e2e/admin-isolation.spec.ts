import { createClient } from "@supabase/supabase-js";
import { expect, test } from "./fixtures";
import { completeOnboarding, signInWithMagicLink, startDemo, uniqueEmail } from "./helpers";

const service = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

/**
 * RLS lets an admin read every row, so /admin works. Everywhere else an
 * admin is a user like any other: their own screens and their data export
 * show only their own rows (DECISIONS.md D30).
 */
test("an admin's own screens and data export show only the admin's data", async ({ page, browser }) => {
  // Someone else's data: a demo visitor, in a browser of their own.
  const visitor = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `10.251.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });
  const visitorPage = await visitor.newPage();
  await startDemo(visitorPage);
  await visitor.close();

  const email = uniqueEmail("admin");
  await signInWithMagicLink(page, email);
  await completeOnboarding(page, { name: "Ana", income: "2.800", essential: "1.400", savings: "30.000", debts: "0" });

  const db = service();
  const adminId: string = (await (await page.request.get("/api/export")).json()).account.id;
  try {
    expect((await db.from("profiles").update({ role: "admin" }).eq("id", adminId)).error).toBeNull();

    // Other people's rows exist, so the checks below aren't empty passes.
    for (const table of ["recurring_costs", "documents", "chat_messages", "audit_log"] as const) {
      const { count } = await db.from(table).select("*", { count: "exact", head: true }).neq("user_id", adminId);
      expect(count, table).toBeGreaterThan(0);
    }

    // The admin view still reads across users.
    expect((await page.goto("/admin"))?.status()).toBe(200);

    // The admin's own screens show none of the demo visitor's data.
    await page.goto("/app/savings");
    await expect(page.locator("main")).toBeVisible();
    await expect(page.getByText("HBO Max")).toHaveCount(0);
    await expect(page.getByText("Glovo Prime")).toHaveCount(0);
    await page.goto("/app/passport");
    await expect(page.getByTestId("documents-panel")).toBeVisible();
    await expect(page.getByText("nomina-noviembre-DEMO.pdf")).toHaveCount(0);
    await page.goto("/app/chat");
    await expect(page.locator("main")).toBeVisible();
    await expect(page.getByText(/Ya tengo tu Pasaporte Financiero cargado/)).toHaveCount(0);

    // More audit rows than one Supabase response holds (1,000): the export pages through them all.
    const extra = Array.from({ length: 1005 }, (_, i) => ({ user_id: adminId, actor: "system", event: "e2e.filler", details: { i } }));
    expect((await db.from("audit_log").insert(extra)).error).toBeNull();

    const res = await page.request.get("/api/export");
    expect(res.status()).toBe(200);
    const exported = await res.json();
    expect(exported.account.id).toBe(adminId);
    expect(exported.audit_log.length).toBeGreaterThanOrEqual(1005);
    expect(new Set(exported.audit_log.map((r: { id: number }) => r.id)).size).toBe(exported.audit_log.length);
    expect(exported.profiles).toHaveLength(1);
    expect(exported.profiles[0].id).toBe(adminId);
    for (const table of ["financial_passports", "documents", "missions", "mission_steps", "agent_tasks", "approvals", "audit_log", "connected_apps", "savings_goals", "recurring_costs", "chat_messages"]) {
      const owners = new Set((exported[table] as { user_id: string }[]).map((r) => r.user_id));
      expect([...owners].filter((o) => o !== adminId), table).toEqual([]);
    }
  } finally {
    await db.auth.admin.deleteUser(adminId);
  }
});
