import { expect, type Page } from "@playwright/test";

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

export function uniqueEmail(tag: string) {
  return `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@e2e.borgio.test`;
}

/** The newest email Mailpit received for `email`. */
async function latestEmail(email: string): Promise<{ subject: string; html: string }> {
  for (let i = 0; i < 30; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
    const body = (await res.json()) as { messages?: { ID: string }[] };
    const id = body.messages?.[0]?.ID;
    if (id) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { Subject: string; HTML: string };
      return { subject: msg.Subject, html: msg.HTML.replace(/&amp;/g, "&") };
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no email for ${email}`);
}

/** Finds the newest magic link Mailpit received for `email`. */
async function magicLinkFor(email: string): Promise<string> {
  const href = (await latestEmail(email)).html.match(/href="([^"]*\/auth\/confirm[^"]*)"/)?.[1];
  if (!href) throw new Error(`no magic link for ${email}`);
  return href;
}

/**
 * The newest link for `email` as Supabase's DEFAULT template builds it (what
 * production sends until SMTP is set up): /auth/v1/verify confirms the token
 * and redirects to /auth/callback?code=…, which only the browser that asked
 * can exchange. Returns that callback path, to open in any browser.
 */
export async function defaultTemplateCallback(email: string): Promise<string> {
  const { subject, html } = await latestEmail(email);
  const hash = html.match(/token_hash=([^&"]+)/)?.[1];
  const redirectTo = html.match(/[?&]next=([^"]+)/)?.[1];
  if (!hash || !redirectTo) throw new Error(`no token in the email for ${email}`);
  const type = /confirm/i.test(subject) ? "signup" : "magiclink";
  const verify = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/verify?token=${hash}&type=${type}&redirect_to=${encodeURIComponent(decodeURIComponent(redirectTo))}`;
  const location = (await fetch(verify, { redirect: "manual" })).headers.get("location");
  const url = new URL(location ?? "about:blank");
  if (url.pathname !== "/auth/callback" || !url.searchParams.get("code")) throw new Error(`verify did not return a code: ${url.pathname}`);
  return `${url.pathname}${url.search}`;
}

export async function requestMagicLink(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: /mandarme el enlace|send me the link/i }).click();
  await expect(page.getByTestId("magic-link-sent")).toBeVisible();
}

export async function signInWithMagicLink(page: Page, email: string) {
  await requestMagicLink(page, email);
  const link = await magicLinkFor(email);
  // The email points at the configured site URL; open it on the test server.
  const url = new URL(link);
  await page.goto(`${url.pathname}${url.search}`);
}

export async function startDemo(page: Page) {
  await page.goto("/");
  await page.locator("[data-testid=start-demo]:visible").first().click();
  await page.waitForURL("**/app", { timeout: 30_000 });
  await expect(page.getByTestId("demo-banner")).toBeVisible();
}

/** One onboarding question at a time. Each step waits until its answer is on screen. */
export function onboardingSteps(page: Page) {
  const input = page.getByTestId("onboarding-input");
  const answered = () => page.locator("[data-bubble=answer]").count();
  const step = async (act: () => Promise<void>) => {
    const before = await answered();
    await act();
    await expect.poll(answered, { timeout: 10_000 }).toBeGreaterThan(before);
  };
  return {
    input,
    send: (v: string) =>
      step(async () => {
        await input.locator("input").fill(v);
        await input.locator("button[type=submit]").click();
      }),
    skip: () => step(() => input.getByRole("button", { name: /prefiero no decirlo|rather not/i }).click()),
    choose: (name: RegExp) => step(() => input.getByRole("button", { name }).click()),
  };
}

/** Completes onboarding with the required answers and skips the rest. */
export async function completeOnboarding(page: Page, answers: { name: string; income: string; essential: string; savings: string; debts: string; stopAtReview?: boolean }) {
  const { input, send, skip, choose } = onboardingSteps(page);
  await page.waitForURL("**/onboarding");
  await send(answers.name);
  await choose(/indefinido|permanent/i);
  await send(answers.income);
  await skip(); // tenure
  await skip(); // age
  await skip(); // region
  await send(answers.essential);
  await skip(); // discretionary
  await send(answers.savings);
  await send(answers.debts);
  await skip(); // missed payments
  await choose(/próximos 12 meses|within 12 months/i);
  // The last answer leads to the review, and the review opens the app.
  await input.locator("input").fill("200.000");
  await input.locator("button[type=submit]").click();
  await expect(page.getByTestId("onboarding-review")).toBeVisible({ timeout: 20_000 });
  if (answers.stopAtReview) return;
  await page.getByTestId("onboarding-finish").click();
  await page.waitForURL("**/app", { timeout: 20_000 });
}

/** Collects console errors and uncaught exceptions; tests assert it stays empty. */
export function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}
