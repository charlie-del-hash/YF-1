import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

/** A clearly-marked sample payslip for the demo profile. Fictional. */
export async function samplePayslipPdf(opts: { name: string; netMonthlyEuros: string; month: string }) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.13, 0.2, 0.22);

  page.drawRectangle({ x: 0, y: 772, width: 595, height: 70, color: rgb(0.9, 0.35, 0.2) });
  page.drawText("DOCUMENTO DE EJEMPLO — DATOS FICTICIOS (DEMO BORGIO)", {
    x: 40, y: 800, size: 13, font: bold, color: rgb(1, 1, 1),
  });
  page.drawText("Nómina", { x: 40, y: 720, size: 26, font: bold, color: ink });
  const rows: [string, string][] = [
    ["Empleada", opts.name],
    ["Periodo", opts.month],
    ["Empresa", "Empresa Ficticia, S.L."],
    ["Líquido a percibir", opts.netMonthlyEuros],
  ];
  rows.forEach(([k, v], i) => {
    page.drawText(k, { x: 40, y: 660 - i * 34, size: 12, font, color: ink });
    page.drawText(v, { x: 240, y: 660 - i * 34, size: 12, font: bold, color: ink });
  });
  page.drawText("Este documento no es real y no tiene validez. Solo sirve para probar Borgio.", {
    x: 40, y: 420, size: 10, font, color: rgb(0.4, 0.4, 0.4),
  });
  return doc.save();
}
