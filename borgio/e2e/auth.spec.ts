import { expect, test } from "./fixtures";
import { defaultTemplateCallback, requestMagicLink, signInWithMagicLink, startDemo, uniqueEmail, watchConsole } from "./helpers";

test("signed-out visitors are sent to sign-in", async ({ page }) => {
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login\?next=%2Fapp/);
});

test("magic link signs a new user in and starts onboarding", async ({ page }) => {
  const errors = watchConsole(page);
  await signInWithMagicLink(page, uniqueEmail("auth"));
  await expect(page).toHaveURL(/\/onboarding/);
  expect(errors).toEqual([]);
});

// Production sends Supabase's default email until SMTP is set up (D6, D33).
test("a default-template link opened in another browser says so; the browser that asked can use it, even twice", async ({ page, browser }) => {
  const email = uniqueEmail("otherbrowser");
  await requestMagicLink(page, email);
  const callback = new URL(await defaultTemplateCallback(email), page.url()).toString();

  // Another browser (a private window, the phone…) has no PKCE verifier: a clear message, not "expired".
  const other = await browser.newContext({ locale: "es-ES" });
  const otherPage = await other.newPage();
  await otherPage.goto(callback);
  await expect(otherPage).toHaveURL(/\/login\?error=link_browser/);
  await expect(otherPage.getByTestId("login-error")).toContainText("mismo navegador");
  await other.close();

  // The browser that asked is signed in, and opening the link again just carries on.
  await page.goto(callback);
  await expect(page).toHaveURL(/\/onboarding/);
  await page.goto(callback);
  await expect(page).toHaveURL(/\/onboarding/);
});

test("demo mode opens Mission Control with the demo banner", async ({ page }) => {
  const errors = watchConsole(page);
  await startDemo(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});
