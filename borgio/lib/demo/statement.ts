import { addDays } from "../plan/state";
import { LUCIA_RECURRING_COSTS } from "./lucia";

/**
 * A made-up statement for the demo: Lucía's last six months, up to `today`.
 * It has the bills already on her list, and two she'd forgotten about.
 */
const AS_THE_BANK_WRITES_IT: Record<string, [string, number]> = {
  Netflix: ["COMPRA TARJ. 4940XXXXXXXX1234 NETFLIX.COM", 5],
  "HBO Max": ["COMPRA TARJ. 4940XXXXXXXX1234 HBO MAX", 9],
  "Disney+": ["COMPRA TARJ. 4940XXXXXXXX1234 DISNEY PLUS", 11],
  Spotify: ["COMPRA TARJ. 4940XXXXXXXX1234 SPOTIFY", 12],
  "iCloud+": ["COMPRA TARJ. 4940XXXXXXXX1234 APPLE.COM/BILL", 14],
  Gimnasio: ["RECIBO GIMNASIO LA LATINA SL", 2],
  "Glovo Prime": ["COMPRA TARJ. 4940XXXXXXXX1234 GLOVO PRIME", 17],
  "Uber One": ["COMPRA TARJ. 4940XXXXXXXX1234 UBER ONE", 18],
  "Fibra + móvil": ["RECIBO MOVISTAR", 7],
  "Luz y gas": ["RECIBO IBERDROLA CLIENTES SAU", 8],
  "Seguro de salud": ["RECIBO SANITAS SA DE SEGUROS", 4],
  "Préstamo coche": ["CUOTA PRESTAMO COCHE", 3],
};
const FORGOTTEN: [string, number, number][] = [
  ["COMPRA TARJ. 4940XXXXXXXX1234 DAZN", 1_999, 20],
  ["COMPRA TARJ. 4940XXXXXXXX1234 DROPBOX", 1_199, 22],
];

export function luciaStatement(today: string): string {
  const rows: [string, string, number][] = [];
  for (let i = 6; i >= 0; i--) {
    const month = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - i, 1)).toISOString().slice(0, 8);
    const on = (day: number) => `${month}${String(day).padStart(2, "0")}`;
    rows.push([on(1), "TRANSFERENCIA ALQUILER", -95_000], [on(28), "NOMINA EMPRESA DE EJEMPLO SL", 265_000]);
    for (const c of LUCIA_RECURRING_COSTS) if (AS_THE_BANK_WRITES_IT[c.name]) rows.push([on(AS_THE_BANK_WRITES_IT[c.name][1]), AS_THE_BANK_WRITES_IT[c.name][0], -c.amount_cents]);
    for (const [text, cents, day] of FORGOTTEN) rows.push([on(day), text, -cents]);
    for (const day of [6, 13, 21, 27]) rows.push([on(day), "COMPRA TARJ. 4940XXXXXXXX1234 MERCADONA", -(4_100 + ((day * 977 + i * 1_313) % 5_200))]);
    rows.push([on(10), "BIZUM CENA", -(1_800 + i * 150)], [on(16), "COMPRA TARJ. 4940XXXXXXXX1234 RESTAURANTE EL PUERTO", -(2_450 + i * 310)]);
  }
  const from = addDays(today, -183);
  const amount = (c: number) => `${c < 0 ? "-" : ""}${Math.floor(Math.abs(c) / 100)},${String(Math.abs(c) % 100).padStart(2, "0")}`;
  return ["Fecha;Concepto;Importe", ...rows.filter(([d]) => d >= from && d <= today).map(([d, text, c]) => `${d.split("-").reverse().join("/")};${text};${amount(c)}`)].join("\n");
}
