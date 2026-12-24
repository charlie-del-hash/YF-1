import { createClient } from "@supabase/supabase-js";
import { expect, test } from "./fixtures";
import { completeOnboarding, signInWithMagicLink, uniqueEmail } from "./helpers";

test("a user can export all their data and delete their account for real", async ({ page }) => {
  const email = uniqueEmail("gdpr");
  await signInWithMagicLink(page, email);
  await completeOnboarding(page, { name: "Iker", income: "3.000", essential: "1.500", savings: "40.000", debts: "200" });

  const exported = await (await page.request.get("/api/export")).json();
  expect(exported.account.email).toBe(email);
  expect(exported.financial_passports[0].fields["employment.net_monthly_income"].value).toBe(300000);
  const userId: string = exported.account.id;

  await page.goto("/app/settings");
  await page.getByTestId("delete-confirm").fill("ELIMINAR");
  await page.getByTestId("delete-account").click();
  await page.waitForURL("**/?deleted=1");
  await expect(page.getByTestId("account-deleted")).toBeVisible();

  // Checked from outside the app: the auth user and every row are gone.
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const { data: user } = await admin.auth.admin.getUserById(userId);
  expect(user.user).toBeNull();
  for (const table of ["profiles", "financial_passports", "audit_log", "chat_messages"] as const) {
    const { count } = await admin.from(table).select("*", { count: "exact", head: true }).eq(table === "profiles" ? "id" : "user_id", userId);
    expect(count, table).toBe(0);
  }
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login/);
});
