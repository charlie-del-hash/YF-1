import { expect, type Page } from "@playwright/test";

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

export function uniqueEmail(tag: string) {
  return `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@e2e.borgio.test`;
}

/** Finds the newest magic link Mailpit received for `email`. */
async function magicLinkFor(email: string): Promise<string> {
  for (let i = 0; i < 30; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
    const body = (await res.json()) as { messages?: { ID: string }[] };
    const id = body.messages?.[0]?.ID;
    if (id) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { HTML: string };
      const href = msg.HTML.match(/href="([^"]*\/auth\/confirm[^"]*)"/)?.[1];
      if (href) return href.replace(/&amp;/g, "&");
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no magic link for ${email}`);
}

export async function signInWithMagicLink(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: /mandarme el enlace|send me the link/i }).click();
  await expect(page.getByTestId("magic-link-sent")).toBeVisible();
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

/** Completes onboarding with the required answers and skips the rest. */
export async function completeOnboarding(page: Page, answers: { name: string; income: string; essential: string; savings: string; debts: string }) {
  await page.waitForURL("**/onboarding");
  const input = page.getByTestId("onboarding-input");
  const answered = () => page.locator("[data-bubble=answer]").count();
  const step = async (act: () => Promise<void>) => {
    const before = await answered();
    await act();
    await expect.poll(answered, { timeout: 10_000 }).toBeGreaterThan(before);
  };
  const send = (v: string) =>
    step(async () => {
      await input.locator("input").fill(v);
      await input.locator("button[type=submit]").click();
    });
  const skip = () => step(() => input.getByRole("button", { name: /prefiero no decirlo|rather not/i }).click());
  const choose = (name: RegExp) => step(() => input.getByRole("button", { name }).click());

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
  // The last answer completes onboarding and navigates away.
  await input.locator("input").fill("200.000");
  await input.locator("button[type=submit]").click();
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
