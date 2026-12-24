import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { completeOnboarding, signInWithMagicLink, uniqueEmail, watchConsole } from "./helpers";

test("a new user onboards, sees a Passport score, uploads and verifies a document, and downloads the PDF", async ({ page }, testInfo) => {
  const errors = watchConsole(page);
  await signInWithMagicLink(page, uniqueEmail("onb"));
  await completeOnboarding(page, { name: "Marta", income: "2.400", essential: "1.200", savings: "30.000", debts: "0" });

  await page.goto("/app/passport");
  const score = Number((await page.getByTestId("completeness-score").textContent())?.replace("%", ""));
  expect(score).toBeGreaterThan(30);
  await expect(page.getByTestId("value-employment.net_monthly_income")).toHaveText(/2\.400\s€/);

  // What the mortgage still needs comes first; empty optional fields are folded away.
  const missing = page.getByTestId("passport-missing");
  await expect(missing.locator("[data-field='personal.age']")).toBeVisible();
  await expect(page.locator("[data-field='insurance.life']")).toBeHidden();
  await missing.getByTestId("edit-personal.age").click();
  await page.getByRole("dialog").getByRole("textbox").fill("34");
  await page.getByRole("dialog").getByRole("button", { name: "Guardar" }).click();
  await expect(missing.locator("[data-field='personal.age']")).toHaveCount(0);
  await expect(page.getByTestId("value-personal.age")).toHaveText("34");
  // Its row moved to its section. The focus goes on to the next thing missing, without jumping down the page.
  await expect(missing.getByRole("button").first()).toBeFocused();
  await page.getByText("Seguros (3)").click();
  await expect(page.locator("[data-field='insurance.life']")).toBeVisible();

  const pdfPath = testInfo.outputPath("nomina.pdf");
  await import("node:fs").then((fs) => fs.writeFileSync(pdfPath, "%PDF-1.4\n% e2e payslip\n"));
  await page.waitForLoadState("networkidle"); // the upload needs the page to be interactive
  await page.getByTestId("file-payslip").setInputFiles(pdfPath);
  await expect(page.locator("[data-doc=payslip][data-has=true]")).toBeVisible();
  await page.getByTestId("verify-employment.net_monthly_income").click();
  await page.getByRole("button", { name: /confirmar y verificar|confirm and verify/i }).click();
  await expect(page.locator("[data-field='employment.net_monthly_income']")).toContainText(/verificado con documento|document-verified/i);

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-pdf").click()]);
  const file = readFileSync(await download.path());
  expect(file.subarray(0, 5).toString()).toBe("%PDF-");
  expect(errors).toEqual([]);
});
