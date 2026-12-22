import AxeBuilder from "@axe-core/playwright";
import type { Page, Request } from "@playwright/test";
import { expect, test } from "./fixtures";
import { completeOnboarding, signInWithMagicLink, startDemo, uniqueEmail, watchConsole } from "./helpers";

// D44: the file is read on the device, and only the bills the user confirms are sent.
const IN_THE_FILE = /MERCADONA|NETFLIX|SPOTIFY|BIZUM|GARCIA|PEREZ|ALQUILER|NOMINA|4940XXXX|TRASPASO|IBERDROLA/i;

function watchRequests(page: Page) {
  const sent: string[] = [];
  const add = (r: Request) => sent.push(`${r.method()} ${decodeURIComponent(r.url())} ${r.postData() ?? ""}`);
  page.on("request", add);
  page.on("websocket", (w) => w.on("framesent", (f) => sent.push(String(f.payload))));
  return sent;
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

  const sent = watchRequests(page);
  await page.getByTestId("statement-file").setInputFiles("test/statements/openpyxl.xlsx");
  await expect(page.getByRole("heading", { name: "Hemos encontrado 10 gastos que se repiten" })).toBeFocused();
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
  expect(sent.filter((s) => IN_THE_FILE.test(s))).toEqual([]);

  // Leave one out, name the rent, and correct an amount, first wrongly.
  await page.locator('[data-bill="Netflix"]').getByRole("checkbox").first().uncheck();
  await rent.getByRole("checkbox").first().check();
  await rent.locator("summary").click();
  await rent.getByLabel("Nombre", { exact: true }).fill("Alquiler del piso");
  const phone = page.locator('[data-bill="Vodafone"]');
  await phone.locator("summary").click();
  await phone.getByLabel("Importe al mes").fill("gratis");
  await page.getByTestId("save-bills").click();
  await expect(phone.getByRole("alert")).toBeVisible();
  await phone.getByLabel("Importe al mes").fill("47,50");
  await expect(page.getByTestId("save-bills")).toContainText("Guardar 8 gastos");
  sent.length = 0;
  await page.getByTestId("save-bills").click();
  await expect(page.getByTestId("import-saved")).toContainText("8 gastos añadidos");

  const saved = sent.filter((s) => s.startsWith("POST") && s.includes("Vodafone"));
  expect(saved).toHaveLength(1);
  expect(saved[0]).toContain("Alquiler del piso");
  expect(sent.filter((s) => /MERCADONA|NETFLIX|BIZUM|GARCIA|PEREZ|NOMINA|4940XXXX|TRASPASO/i.test(s))).toEqual([]);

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
  await file.setInputFiles("test/statements/spanish.csv");
  await expect(page.getByTestId("import-review")).toBeVisible();
  await expect(page.getByTestId("import-error")).toHaveCount(0);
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
