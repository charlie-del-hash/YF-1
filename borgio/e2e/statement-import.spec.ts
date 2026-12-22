import AxeBuilder from "@axe-core/playwright";
import type { Page, Request } from "@playwright/test";
import { expect, test } from "./fixtures";
import { completeOnboarding, signInWithMagicLink, startDemo, uniqueEmail, watchConsole } from "./helpers";

/**
 * D44: the file is read on the device. Looking for its text in what's sent
 * isn't enough: Playwright doesn't show the body of an upload, and an .xlsx is
 * compressed. So nothing that could carry a file may leave at all: no request
 * other than GET, and no websocket message. The addresses are checked for text.
 */
const IN_THE_FILE = /MERCADONA|NETFLIX|SPOTIFY|BIZUM|GARCIA|PEREZ|ALQUILER|NOMINA|4940XXXX|TRASPASO|IBERDROLA/i;
function watchSending(page: Page) {
  const sent: { what: string; body: string }[] = [];
  const addresses: string[] = [];
  page.on("request", (r: Request) => {
    addresses.push(decodeURIComponent(r.url()));
    if (r.method() !== "GET") sent.push({ what: `${r.method()} ${r.url()}`, body: r.postData() ?? "(not shown)" });
  });
  page.on("websocket", (w) => w.on("framesent", (f) => sent.push({ what: `websocket ${w.url()}`, body: String(f.payload) })));
  return { sent, leaks: () => addresses.filter((a) => IN_THE_FILE.test(a)) };
}
const accessible = async (page: Page) => (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.filter((v) => ["serious", "critical"].includes(v.impact ?? "")).map((v) => v.id);

test("a new user finds their bills in a statement, and the file never leaves the phone", async ({ page }) => {
  await signInWithMagicLink(page, uniqueEmail("statement"));
  await completeOnboarding(page, { name: "Ana", income: "2.400", essential: "1.300", savings: "25.000", debts: "150" });
  const errors = watchConsole(page);
  await page.goto("/app/savings");
  await page.getByTestId("import-statement").click();
  await page.waitForURL("**/app/savings/import");
  await expect(page.getByTestId("sample-statement")).toHaveCount(0);
  expect(await accessible(page)).toEqual([]);

  const { sent, leaks } = watchSending(page);
  await page.getByTestId("statement-file").setInputFiles("test/statements/openpyxl.xlsx");
  await expect(page.getByRole("heading", { name: "Hemos encontrado 10 posibles gastos fijos" })).toBeFocused();
  await expect(page.getByTestId("bills-new").locator("li[data-bill]")).toHaveCount(8);
  await expect(page.locator('[data-bill="Iberdrola"]')).toContainText(/43\s€\/mes/);
  await expect(page.locator('[data-bill="Iberdrola"]')).toContainText(/Cada dos meses, 86\s€ de media/);
  // The rent goes to a person: no name, and not ticked.
  const rent = page.getByTestId("bills-look").locator("li[data-bill]").first();
  await expect(rent).toContainText("¿Es tu alquiler?");
  await expect(rent.getByRole("checkbox").first()).not.toBeChecked();
  await expect(page.locator("main")).not.toContainText(/garc[ií]a|p[eé]rez/i);
  expect(await accessible(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Leave one out, name the rent, and correct an amount, first wrongly.
  await page.locator('[data-bill="Netflix"]').getByRole("checkbox").first().uncheck();
  await rent.getByRole("checkbox").first().check();
  await rent.locator("summary").click();
  await rent.getByLabel("Nombre", { exact: true }).fill("Alquiler del piso");
  const phone = page.locator('[data-bill="Vodafone"]');
  await phone.locator("summary").click();
  const money = phone.getByLabel("Importe al mes");
  await money.fill("gratis");
  await phone.locator("summary").click();
  await page.getByTestId("save-bills").click();
  // It opens again, at the field to correct, and stays open while they type.
  await expect(phone.getByRole("alert")).toBeVisible();
  await expect(money).toBeFocused();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("47,50");
  await expect(money).toHaveValue("47,50");
  await expect(page.getByTestId("save-bills")).toContainText("Guardar 8 gastos");
  // Up to here, nothing at all.
  expect([sent, leaks()]).toEqual([[], []]);

  await page.getByTestId("save-bills").click();
  await expect(page.getByRole("heading", { name: "8 gastos añadidos a tu lista" })).toBeFocused();
  // One request, with what was ticked and nothing else.
  expect(sent.map((s) => s.what)).toEqual([expect.stringMatching(/^POST .*\/app\/savings\/import$/)]);
  const [bills] = JSON.parse(sent[0].body) as { name: string }[][];
  expect(bills.map((b) => Object.keys(b).sort())).toEqual(Array(8).fill(["amountCents", "category", "essential", "frequency", "name"]));
  expect(bills.map((b) => b.name).sort()).toEqual(["Alquiler del piso", "Amazon Prime", "Comisión del banco", "Estudio Pilates La Latina", "Iberdrola", "Préstamo", "Spotify", "Vodafone"]);
  expect(leaks()).toEqual([]);

  await page.getByRole("link", { name: "Ver mis gastos" }).click();
  await page.waitForURL("**/app/savings");
  await expect(page.locator('[data-cost="Vodafone"]')).toContainText(/47,50\s€/);
  await expect(page.locator('[data-cost="Alquiler del piso"]')).toContainText("Esencial");
  await expect(page.locator('[data-cost="Netflix"]')).toHaveCount(0);

  // The same file again: what was saved is already on the list.
  await page.goto("/app/savings/import");
  await page.getByTestId("statement-file").setInputFiles("test/statements/norma43.txt");
  await expect(page.getByTestId("bills-already")).toBeVisible();
  await expect(page.getByTestId("bills-new").locator("li[data-bill]")).toHaveCount(1);
  await expect(page.getByTestId("save-bills")).toContainText("Guardar un gasto");
  expect(errors).toEqual([]);
});

test("a file that won't do says why, and another can be tried", async ({ page }) => {
  await startDemo(page);
  await page.goto("/app/savings/import");
  const file = page.getByTestId("statement-file");
  await file.setInputFiles({ name: "extracto.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") });
  await expect(page.getByTestId("import-error")).toHaveAttribute("data-error", "pdf");
  await expect(page.getByTestId("import-error")).toContainText("Un PDF o una foto no nos sirven");
  await expect(page.getByText("Entra en la web de tu banco")).toBeVisible();
  await file.setInputFiles({ name: "notas.txt", mimeType: "text/plain", buffer: Buffer.from("hola") });
  await expect(page.getByTestId("import-error")).toHaveAttribute("data-error", "no_columns");
  await expect(page.getByTestId("choose-statement")).toBeFocused();
  await file.setInputFiles({ name: "tarjeta.csv", mimeType: "text/csv", buffer: Buffer.from("Fecha;Concepto;Importe\n01/02/2026;NETFLIX;12,99\n02/02/2026;SPOTIFY;11,99\n03/02/2026;MERCADONA;40,00\n") });
  await expect(page.getByTestId("import-error")).toContainText("Parece el extracto de una tarjeta");
  await file.setInputFiles("test/statements/spanish.csv");
  await expect(page.getByTestId("import-review")).toBeVisible();
  await expect(page.getByTestId("import-error")).toHaveCount(0);
});

test("a lost connection never leaves the screen waiting, or bills added twice without saying so", async ({ page }) => {
  await startDemo(page);
  await page.goto("/app/savings/import");
  await page.waitForLoadState("networkidle");
  // The reader can't be loaded.
  const chunks = "**/_next/static/chunks/**";
  await page.route(chunks, (route) => route.abort());
  await page.getByTestId("statement-file").setInputFiles("test/statements/spanish.csv");
  await expect(page.getByTestId("import-error")).toHaveAttribute("data-error", "offline");
  await expect(page.getByTestId("choose-statement")).toBeEnabled();
  await page.unroute(chunks);
  await page.reload();

  // The bills are saved, but the answer never arrives.
  await page.getByTestId("statement-file").setInputFiles("test/statements/spanish.csv");
  await expect(page.getByTestId("import-review")).toBeVisible();
  const saves = (url: URL) => url.pathname === "/app/savings/import";
  await page.route(saves, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch();
    await route.abort();
  });
  await page.getByTestId("save-bills").click();
  await expect(page.getByRole("alert").filter({ hasText: "Compruébalo en tu lista antes de repetirlo" })).toBeVisible();
  await page.unroute(saves);
  // Another file starts clean.
  await page.getByRole("button", { name: "Elegir otro archivo" }).click();
  await page.getByTestId("statement-file").setInputFiles("test/statements/norma43.txt");
  await expect(page.getByTestId("import-review")).toBeVisible();
  await expect(page.getByText("Compruébalo en tu lista")).toHaveCount(0);
});

test("a demo visitor tries the sample, and finds two subscriptions Lucía had forgotten", async ({ page }) => {
  await startDemo(page);
  await page.goto("/app/savings/import");
  await page.getByTestId("sample-statement").click();
  await expect(page.getByTestId("bills-new").locator("li[data-bill]")).toHaveCount(2);
  await expect(page.getByTestId("bills-already")).toContainText("12");
  // One tap after choosing.
  await expect(page.getByTestId("save-bills")).toBeInViewport();
  await page.getByTestId("save-bills").click();
  await expect(page.getByTestId("import-saved")).toContainText("2 gastos añadidos");
  await page.getByTestId("start-cut_spending").click();
  await expect(page.getByTestId("approve")).toBeVisible({ timeout: 30_000 });
  // One more streaming service means one more to choose from.
  await expect(page.locator("main")).toContainText(/Netflix|DAZN|HBO/);
});
