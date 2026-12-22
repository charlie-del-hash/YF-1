/**
 * What buying a resale home costs besides its price (DECISIONS.md D41): the
 * transfer tax (ITP), at each region's GENERAL rate, and an estimate for
 * notary, registry, agency and valuation. Reduced rates (young buyers, large
 * families, disability...) are never applied here: whether someone qualifies
 * depends on things Borgio doesn't know.
 *
 * To update: the Ministry of Finance publishes "Tributación autonómica.
 * Medidas <year>" (hacienda.gob.es); chapter IV has each region's scale and
 * the law behind it. Change the rate, its law and `TAX_AS_OF` together.
 */
import type { REGIONS } from "../passport/fields";

export type Region = (typeof REGIONS)[number];

const eur = (n: number) => Math.round(n * 100);
type Band = { upTo: number; rate: number };

export type TransferTax = {
  /**
   * `slices`: each rate applies to its own part of the price.
   * `whole`: the band the price falls in sets one rate for all of it.
   */
  mode: "slices" | "whole";
  bands: readonly Band[];
  /** The law that sets it, as the source cites it. */
  law: string;
  source: "hacienda" | "aeat" | "euskadi" | "navarra";
};

const REST = Number.POSITIVE_INFINITY;
const flat = (rate: number, law: string, source: TransferTax["source"] = "hacienda"): TransferTax => ({ mode: "whole", bands: [{ upTo: REST, rate }], law, source });
const scale = (mode: TransferTax["mode"], bands: [number, number][], law: string): TransferTax => ({
  mode,
  bands: bands.map(([upTo, rate]) => ({ upTo: upTo === REST ? REST : eur(upTo), rate })),
  law,
  source: "hacienda",
});

/** When each source was up to date: the date of the Ministry's report, and the day the other pages were read. */
export const TAX_AS_OF: Record<TransferTax["source"], string> = { hacienda: "2026-09-23", aeat: "2026-12-22", euskadi: "2026-12-22", navarra: "2026-12-22" };

/** Not applied, because they're reductions. In Madrid: 10% off the tax for a main home up to 250.000 € and, announced for 2027, 4% for buyers under 40. */
export const TRANSFER_TAX: Record<Region, TransferTax> = {
  andalucia: flat(0.07, "art. 41 Ley 5/2021"),
  aragon: scale("slices", [[400_000, 0.08], [450_000, 0.085], [500_000, 0.09], [750_000, 0.095], [REST, 0.1]], "art. 121-1 D.Leg. 1/2005"),
  // One rate for the whole price, by its value: tax ruling 1/2018 applies 9% to all of 480.000 €.
  asturias: scale("whole", [[300_000, 0.08], [500_000, 0.09], [REST, 0.1]], "art. 26 D.Leg. 2/2014"),
  baleares: scale("slices", [[400_000, 0.08], [600_000, 0.09], [1_000_000, 0.1], [2_000_000, 0.12], [REST, 0.13]], "art. 10 D.Leg. 1/2014"),
  canarias: flat(0.065, "art. 31 D.Leg. 1/2009"),
  cantabria: flat(0.09, "art. 9.1 D.Leg. 62/2008"),
  castilla_la_mancha: flat(0.09, "art. 19.1 Ley 8/2013"),
  castilla_y_leon: scale("slices", [[250_000, 0.08], [REST, 0.1]], "arts. 24 y 25 D.Leg. 1/2013"),
  cataluna: scale("slices", [[600_000, 0.1], [900_000, 0.11], [1_500_000, 0.12], [REST, 0.13]], "art. 641-1 D.Leg. 1/2024"),
  // State rate of 6%, halved (art. 57 bis).
  ceuta: flat(0.03, "arts. 11 y 57 bis RDLeg 1/1993", "aeat"),
  comunidad_valenciana: scale("whole", [[1_000_000, 0.09], [REST, 0.11]], "art. 13.Uno Ley 13/1997"),
  extremadura: scale("slices", [[360_000, 0.08], [600_000, 0.1], [REST, 0.11]], "art. 36 D.Leg. 1/2018"),
  galicia: flat(0.08, "art. 14.Uno D.Leg. 1/2011"),
  la_rioja: flat(0.07, "art. 44.1 Ley 10/2017"),
  madrid: flat(0.06, "art. 28.1 D.Leg. 1/2010"),
  melilla: flat(0.03, "arts. 11 y 57 bis RDLeg 1/1993", "aeat"),
  murcia: flat(0.0775, "art. 6.1 D.Leg. 1/2010"),
  // From 2027 it falls to 3% for some main homes, reported in December 2026.
  navarra: flat(0.06, "DFL 129/1999", "navarra"),
  // The same rate for homes in the three provinces.
  pais_vasco: flat(0.04, "NF 1/2011 Bizkaia, NF 18/1987 Gipuzkoa, NF 11/2003 Álava", "euskadi"),
};

/** Notary, registry, agency and valuation. Our estimate, not an official figure: fees grow slowly with the price. */
export const OTHER_COSTS = { rate: 0.01, minCents: eur(1_500) } as const;

export function transferTax(priceCents: number, region: Region): number {
  const { mode, bands } = TRANSFER_TAX[region];
  if (priceCents <= 0) return 0;
  if (mode === "whole") return Math.round(priceCents * bands.find((b) => priceCents <= b.upTo)!.rate);
  let from = 0;
  let tax = 0;
  for (const b of bands) {
    if (priceCents <= from) break;
    tax += (Math.min(priceCents, b.upTo) - from) * b.rate;
    from = b.upTo;
  }
  return Math.round(tax);
}

export function otherCosts(priceCents: number): number {
  return priceCents <= 0 ? 0 : Math.max(OTHER_COSTS.minCents, Math.round(priceCents * OTHER_COSTS.rate));
}
