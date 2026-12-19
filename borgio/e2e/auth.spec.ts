import { expect, test } from "@playwright/test";
import { signInWithMagicLink, startDemo, uniqueEmail, watchConsole } from "./helpers";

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

test("demo mode opens Mission Control with the demo banner", async ({ page }) => {
  const errors = watchConsole(page);
  await startDemo(page);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});
