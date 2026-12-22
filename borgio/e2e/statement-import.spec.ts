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
  expect(bills.map((b) => b.name).sort()).toEqual(["Alquiler del piso", "Amazon Prime", "Comisión del banco", "Estudio Pilates", "Iberdrola", "Préstamo", "Spotify", "Vodafone"]);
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

// D45
test("a typical month from the same file: what it can't place is asked, and only three figures are sent", async ({ page }) => {
  await signInWithMagicLink(page, uniqueEmail("month"));
  await completeOnboarding(page, { name: "Ana", income: "2.400", essential: "1.300", savings: "25.000", debts: "150" });
  await page.goto("/app/savings/import");
  await page.getByTestId("statement-file").setInputFiles("test/statements/libreoffice.xlsx");
  // The rent, named and saved as a bill, isn't asked about again.
  const rent = page.getByTestId("bills-look").locator("li[data-bill]").first();
  await rent.getByRole("checkbox").first().check();
  await rent.locator("summary").click();
  await rent.getByLabel("Nombre", { exact: true }).fill("Alquiler del piso");
  await page.getByTestId("save-bills").click();
  await page.getByTestId("to-month").click();

  const month = page.getByTestId("statement-month");
  await expect(month).toContainText("Según 5 meses completos, de julio de 2026 a noviembre de 2026");
  await expect(page.getByRole("heading", { name: "Tu mes típico" })).toBeFocused();
  await expect(month.locator('[data-ask="transfer_repeat"]')).toHaveCount(0);
  // Until everything is answered there's no figure that could be taken for the right one.
  const figure = (key: string) => month.locator(`[data-figure="${key}"]`);
  await expect(figure("expenses.essential_monthly")).toContainText("Falta decirnos 3 gastos");
  await expect(figure("expenses.essential_monthly").getByRole("textbox")).toHaveCount(0);
  await expect(figure("expenses.essential_monthly").getByRole("checkbox")).toBeDisabled();
  await expect(page.getByTestId("save-month")).toBeDisabled();
  await expect(page.getByTestId("save-month")).toContainText("Dinos qué son los 3 gastos de arriba");
  const place = (ask: string, use: string) => month.locator(`[data-ask="${ask}"]`).getByText(use, { exact: true }).click();
  await place("credit_card", "Variable");
  await place("cash", "Variable");
  await place("bizum", "No contar");

  await expect(figure("employment.net_monthly_income").getByRole("textbox")).toHaveValue("2.650");
  await expect(figure("employment.net_monthly_income")).toContainText(/Ahora: 2\.400\s€/);
  // 251,12 € of bills and groceries, and 950 € of rent. 116,70 € of the rest, 190,66 € of the credit card and 50 € in cash.
  await expect(figure("expenses.essential_monthly").getByRole("textbox")).toHaveValue("1.201");
  await expect(figure("expenses.discretionary_monthly").getByRole("textbox")).toHaveValue("357");
  await figure("expenses.essential_monthly").locator("summary").click();
  await expect(figure("expenses.essential_monthly")).toContainText(/Supermercado128,74\s€/);
  await expect(figure("expenses.essential_monthly")).toContainText(/Alquiler del piso950\s€/);
  await expect(month).toContainText(/No contamos: Traspasos y ahorro \(300\s€\), Préstamos \(180\s€\), Gastos que ya no pagas \(30\s€\), Bizum que envías \(20\s€\)/);
  // The loan is 180 €, and the Passport says 150 € of debts.
  await expect(page.getByTestId("loans-check")).toContainText(/180\s€ al mes.*tienes 150\s€/);
  await expect(page.locator("main")).not.toContainText(/garc[ií]a|p[eé]rez/i);
  expect(await accessible(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Income stays as it was; one figure is corrected.
  await figure("employment.net_monthly_income").getByRole("checkbox").first().uncheck();
  const variable = figure("expenses.discretionary_monthly").getByRole("textbox");
  await variable.fill("mucho");
  const { sent, leaks } = watchSending(page);
  await page.getByTestId("save-month").click();
  await expect(variable).toBeFocused();
  await variable.fill("400");
  expect(sent).toEqual([]);
  await page.getByTestId("save-month").click();
  await expect(page.getByTestId("month-saved")).toBeVisible();
  // The two figures, and nothing else.
  expect(sent.map((s) => JSON.parse(s.body))).toEqual([[{ key: "expenses.essential_monthly", value: 120_100 }], [{ key: "expenses.discretionary_monthly", value: 40_000 }]]);
  expect(leaks()).toEqual([]);

  await page.goto("/app/passport");
  await expect(page.getByTestId("value-employment.net_monthly_income")).toHaveText(/2\.400\s€/);
  await expect(page.getByTestId("value-expenses.essential_monthly")).toHaveText(/1\.201\s€/);
  await expect(page.getByTestId("value-expenses.discretionary_monthly")).toHaveText(/400\s€/);
  await expect(page.locator('[data-field="expenses.essential_monthly"]')).toContainText("Declarado por ti");
});

test("the month can be worked out without saving any bill, and pay that has stopped is said", async ({ page }) => {
  await startDemo(page);
  await page.goto("/app/savings/import");
  const months = ["07", "08", "09", "10", "11"];
  const rows = months.flatMap((x, i) => [`05/${x}/2026;COMPRA MERCADONA;-${100 + i},00`, `08/${x}/2026;NETFLIX.COM;-12,99`, ...(i < 3 ? [`28/${x}/2026;NOMINA EMPRESA SL;1.800,00`] : [])]);
  const csv = ["Fecha;Concepto;Importe", "01/07/2026;COMPRA LIDL;-1,00", ...rows, "15/09/2026;TRANSFERENCIA VENTA COCHE;12.000,00", "30/11/2026;COMPRA LIDL;-1,00"].join("\n");
  await page.getByTestId("statement-file").setInputFiles({ name: "movimientos.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByTestId("import-review")).toBeVisible();
  for (const box of await page.getByTestId("import-review").getByRole("checkbox", { checked: true }).all()) await box.uncheck();
  await page.getByTestId("to-month").click();
  const income = page.locator('[data-figure="employment.net_monthly_income"]');
  await expect(income).toContainText("Desde octubre de 2026 no vemos tu nómina");
  // Money that came once isn't offered as income.
  await expect(income).toContainText(/en septiembre de 2026 entraron 12\.000\s€\. No lo sumamos/);
  await expect(income.getByRole("checkbox")).toHaveCount(1);
  await expect(income.getByRole("textbox")).toHaveValue("");
  await expect(income.getByRole("checkbox").first()).not.toBeChecked();
  // Nothing to ask, so the spending is ready: (510 + 2) / 5 and Netflix.
  await expect(page.locator('[data-figure="expenses.essential_monthly"]').getByRole("textbox")).toHaveValue("102");
  await expect(page.locator('[data-figure="expenses.discretionary_monthly"]').getByRole("textbox")).toHaveValue("13");
  // Writing what they're paid now ticks it.
  await income.getByRole("textbox").fill("900");
  await expect(income.getByRole("checkbox").first()).toBeChecked();
  await expect(page.getByTestId("save-month")).toBeEnabled();
});

test("in the demo, a verified income isn't replaced unless they ask", async ({ page }) => {
  await startDemo(page);
  await page.goto("/app/savings/import");
  await page.getByTestId("sample-statement").click();
  await page.getByTestId("save-bills").click();
  await page.getByTestId("to-month").click();
  const income = page.locator('[data-figure="employment.net_monthly_income"]');
  await expect(income).toContainText("Verificado con documento");
  await expect(income.getByRole("checkbox").first()).not.toBeChecked();
});
