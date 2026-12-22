import { createClient } from "@supabase/supabase-js";
import { E2E_CRON_SECRET } from "./constants";
import { expect, test } from "./fixtures";
import { signInWithMagicLink, startDemo, uniqueEmail } from "./helpers";

const service = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

// D36: Vercel Cron calls this daily with "Authorization: Bearer $CRON_SECRET".
test("the daily cron refuses without its secret, and with it deletes demo visitors older than a day", async ({ page, request }) => {
  expect((await request.get("/api/cron/daily")).status()).toBe(401);
  expect((await request.get("/api/cron/daily", { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);

  await startDemo(page);
  const demoId: string = (await (await page.request.get("/api/export")).json()).account.id;
  const db = service();
  const yesterday = new Date(Date.now() - 25 * 3600_000).toISOString();
  expect((await db.from("profiles").update({ created_at: yesterday }).eq("id", demoId)).error).toBeNull();

  const res = await request.get("/api/cron/daily", { headers: { authorization: `Bearer ${E2E_CRON_SECRET}` } });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.ok).toBe(true);
  expect(body.demosDeleted).toEqual(expect.any(Number));
  expect(body.swept).toHaveProperty("rate_limits");
  // Another test may be calling the cron too: what matters is that this visitor is gone.
  await expect.poll(async () => (await db.auth.admin.getUserById(demoId)).data.user, { timeout: 20_000 }).toBeNull();
});

// D35/D36: with Hobby's 1-hour logs, failures are kept where an admin can see them.
test("a failed sign-in link is recorded without its code, and listed on /admin", async ({ page, browser }) => {
  const other = await browser.newContext({ locale: "es-ES" });
  const otherPage = await other.newPage();
  await otherPage.goto(new URL("/auth/callback?code=not-a-real-code&next=%2Fapp", test.info().project.use.baseURL).toString());
  await expect(otherPage).toHaveURL(/\/login\?error=link_browser/);
  await other.close();

  const db = service();
  const { data: errors } = await db.rpc("recent_app_errors", { p_limit: 50 });
  const row = (errors ?? []).find((e: { kind: string; message: string }) => e.kind === "auth_link" && e.message.includes("other_browser"));
  expect(row).toBeTruthy();
  expect(row.path).toBe("/auth/callback");

  const email = uniqueEmail("errors-admin");
  await signInWithMagicLink(page, email);
  const adminId: string = (await (await page.request.get("/api/export")).json()).account.id;
  try {
    expect((await db.from("profiles").update({ role: "admin" }).eq("id", adminId)).error).toBeNull();
    await page.goto("/admin");
    await expect(page.getByTestId("admin-errors")).toContainText("other_browser");
    await expect(page.getByTestId("admin-errors")).not.toContainText("not-a-real-code");
  } finally {
    await db.auth.admin.deleteUser(adminId);
  }
});
