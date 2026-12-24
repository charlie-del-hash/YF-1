/**
 * Measures how easy the screens are to use, so UX changes can be compared
 * before and after (ROADMAP.md). It walks through the app as a brand-new user
 * and as a demo visitor, and for each screen records:
 *   - its length in phone (or desktop) screens;
 *   - where its key element starts, in screens (below 1.0 = visible without scrolling);
 *   - how many things can be tapped, and whether it scrolls sideways.
 *
 * Needs the local stack and a running production build:
 *   pnpm build && pnpm start -p 3100
 *   node --env-file=.env.local scripts/ux-audit.mjs <output-dir> [base-url]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, devices } from "@playwright/test";

const OUT = process.argv[2];
const BASE = process.argv[3] ?? "http://localhost:3100";
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
if (!OUT) throw new Error("usage: node scripts/ux-audit.mjs <output-dir> [base-url]");
mkdirSync(OUT, { recursive: true });

const PHONE = { viewport: { width: 390, height: 844 }, userAgent: devices["Pixel 7"].userAgent, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
const DESKTOP = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };

/** Screen -> the element someone came for. The first selector that exists wins. */
const SCREENS = [
  ["home", "/app", ["[data-testid=next-step]", "[data-testid=approval-item]", "#start-title"]],
  ["chat", "/app/chat", ["[data-testid=chat-input]"]],
  ["passport", "/app/passport", ["[data-testid=passport-missing]", "[data-testid=documents-panel]"]],
  ["mortgage", "/app/mortgage", ["[data-testid=verdict]", "[data-testid=affordability-result]"]],
  ["savings", "/app/savings", ["[data-testid=start-cut_spending]", "[data-testid=quick-costs]"]],
  ["import", "/app/savings/import", ["[data-testid=choose-statement]"]],
  ["more", "/app/more", ["main a"]],
  ["settings", "/app/settings", ["h1"]],
  ["insurance", "/app/insurance", ["h1"]],
  ["investments", "/app/investments", ["h1"]],
  ["connected-apps", "/app/connected-apps", ["h1"]],
];

const rows = [];
async function measure(page, who, device, [name, path, keys]) {
  await page.goto(`${BASE}${path}`, { waitUntil: "load" });
  await page.waitForTimeout(350);
  const m = await page.evaluate((selectors) => {
    const vh = window.innerHeight;
    const el = selectors.map((s) => document.querySelector(s)).find(Boolean);
    const tappable = [...document.querySelectorAll("main a, main button, main input, main [role=switch], main [role=slider]")].filter((e) => e.getClientRects().length);
    return {
      screens: document.documentElement.scrollHeight / vh,
      keyAt: el ? (el.getBoundingClientRect().top + window.scrollY) / vh : null,
      tappable: tappable.length,
      sideways: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  }, keys);
  await page.screenshot({ path: `${OUT}/${device}-${who}-${name}.png`, fullPage: true });
  rows.push({ who, device, screen: name, ...m });
}

async function demo(ctx) {
  const page = await ctx.newPage();
  await page.goto(BASE);
  await page.locator("[data-testid=start-demo]:visible").first().click();
  await page.waitForURL("**/app", { timeout: 30_000 });
  return page;
}

async function newUser(ctx) {
  const page = await ctx.newPage();
  const email = `ux-${Date.now()}@e2e.borgio.test`;
  await page.goto(`${BASE}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: /mandarme el enlace/i }).click();
  await page.getByTestId("magic-link-sent").waitFor();
  let href;
  for (let i = 0; i < 20 && !href; i++) {
    const { messages } = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    if (messages?.[0]) href = (await (await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)).json()).HTML.match(/href="([^"]*\/auth\/confirm[^"]*)"/)?.[1].replace(/&amp;/g, "&");
    else await new Promise((r) => setTimeout(r, 300));
  }
  const url = new URL(href);
  await page.goto(`${BASE}${url.pathname}${url.search}`);
  await page.waitForURL("**/onboarding");
  await page.screenshot({ path: `${OUT}/phone-new-onboarding.png` });

  // The required answers, skipping whatever can be skipped.
  const input = page.getByTestId("onboarding-input");
  const answered = () => page.locator("[data-bubble=answer]").count();
  const step = async (act) => {
    const before = await answered();
    await act();
    for (let i = 0; i < 50 && (await answered()) <= before; i++) await page.waitForTimeout(100);
  };
  const send = (v) => step(async () => { await input.locator("input").fill(v); await input.locator("button[type=submit]").click(); });
  const skip = () => step(() => input.getByRole("button", { name: /prefiero no decirlo/i }).click());
  const choose = (re) => step(() => input.getByRole("button", { name: re }).click());
  await send("Ana");
  await choose(/indefinido/i);
  await send("2.400");
  await skip(); await skip(); await skip();
  await send("1.300");
  await skip();
  await send("25.000");
  await send("150");
  await skip();
  await choose(/próximos 12 meses/i);
  await input.locator("input").fill("200.000");
  await input.locator("button[type=submit]").click();
  // From increment 2 on, there's a review step before the app opens.
  await Promise.race([page.waitForURL("**/app"), page.getByTestId("onboarding-review").waitFor()]);
  if (await page.getByTestId("onboarding-review").isVisible().catch(() => false)) {
    await page.screenshot({ path: `${OUT}/phone-new-onboarding-review.png`, fullPage: true });
    await page.getByTestId("onboarding-finish").click();
    await page.waitForURL("**/app");
  }
  return page;
}

const browser = await chromium.launch();
const context = (opts, n) => browser.newContext({ ...opts, locale: "es-ES", timezoneId: "Europe/Madrid", extraHTTPHeaders: { "x-forwarded-for": `10.88.${Math.floor(Math.random() * 250)}.${n}` } });

await Promise.all([
  (async () => {
    const page = await newUser(await context(PHONE, 1));
    for (const s of SCREENS) await measure(page, "new", "phone", s);
  })(),
  (async () => {
    const page = await demo(await context(PHONE, 2));
    for (const s of SCREENS) await measure(page, "demo", "phone", s);
  })(),
  (async () => {
    const ctx = await context(DESKTOP, 3);
    const page = await demo(ctx);
    for (const s of SCREENS.slice(0, 5)) await measure(page, "demo", "desktop", s);
  })(),
  (async () => {
    const page = await (await context(PHONE, 4)).newPage();
    await measure(page, "visitor", "phone", ["landing", "/", ["[data-testid=start-demo]"]]);
    await measure(page, "visitor", "phone", ["login", "/login", ["input[type=email]"]]);
  })(),
]);
await browser.close();

rows.sort((a, b) => a.device.localeCompare(b.device) || a.who.localeCompare(b.who));
writeFileSync(`${OUT}/ux.json`, JSON.stringify(rows, null, 2));
console.log("device   who      screen          length  key element at  tappable  sideways");
for (const r of rows) {
  console.log(`${r.device.padEnd(8)} ${r.who.padEnd(8)} ${r.screen.padEnd(15)} ${r.screens.toFixed(1).padStart(5)}   ${(r.keyAt === null ? "—" : r.keyAt.toFixed(2)).padStart(8)}        ${String(r.tappable).padStart(4)}      ${r.sideways ? "YES" : "no"}`);
}
