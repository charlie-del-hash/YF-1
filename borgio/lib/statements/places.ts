/**
 * Everyday places, and what kind of spending they are. Only for working out a
 * typical month: whether something is a bill is decided in recurring.ts. What
 * isn't here is asked about, never guessed.
 */
import { FUEL, GROCERIES } from "./companies";

export type SpendingLabel =
  | "groceries" | "health" | "education" | "taxes" | "utilities" | "telecom" | "insurance" | "transport" | "community" | "social_security"
  | "restaurants" | "shopping" | "leisure" | "streaming" | "music" | "software" | "gym" | "fees" | "other_bills"
  | "own_transfers" | "loans" | "stopped";

export const ESSENTIAL_LABELS: ReadonlySet<SpendingLabel> = new Set(["groceries", "health", "education", "taxes", "utilities", "telecom", "insurance", "transport", "community", "social_security"]);

type Rule = [RegExp, SpendingLabel];

/** Where people go to eat, shop or have fun. These win over any other name in the text: "Bar Ocaso", "Restaurante La Hacienda". */
const VISITS: Rule[] = [
  [/\b(GLOVO|JUST ?EAT|UBER ?EATS|DELIVEROO|RESTAURANTES?|BAR|CAFE|CAFETERIA|CERVECERIA|TABERNA|MESON|ASADOR|PIZZERIA|PIZZA|TELEPIZZA|DOMINOS|BURGER|MCDONALD\w*|KFC|STARBUCKS|VIPS|GOIKO|FOSTERS|SUSHI|KEBAB|HELADERIA|100 ?MONTADITOS|(?<!DE )(?<!DE LA )RODILLA)\b/, "restaurants"],
  [/\b(ZARA|H ?& ?M|PRIMARK|MANGO|PULL ?& ?BEAR|BERSHKA|STRADIVARIUS|LEFTIES|DECATHLON|IKEA|LEROY MERLIN|AMAZON|AMZN|ALIEXPRESS|SHEIN|TEMU|EL CORTE INGLES|MEDIA ?MARKT|FNAC|PC ?COMPONENTES|CASA DEL LIBRO|DRUNI|PRIMOR|SEPHORA|KIABI|VINTED|WALLAPOP|TIGER|TEDI|ACTION|PRENATAL|SPRINGFIELD|CORTEFIEL|WOMENSECRET|OYSHO|PARFOIS|EBAY)\b/, "shopping"],
  [/\b(CINE|CINES|CINESA|YELMO|TICKETMASTER|ENTRADAS|TEATRO|MUSEO|BOOKING|AIRBNB|RYANAIR|VUELING|IBERIA|EASYJET|HOTEL|HOSTAL|CAMPING|EDREAMS|STEAM|PLAYSTATION|NINTENDO|XBOX|LOTERIAS?|PARQUE WARNER|PORT ?AVENTURA)\b/, "leisure"],
];
const PLACES: Rule[] = [
  [/\b(METRO|EMT|TMB|RENFE|RODALIES|CERCANIAS|ALSA|AVANZA|AUTOBUS(ES)?|TAXI|CABIFY|UBER|BOLT|FREENOW|PARKING|APARCAMIENTO|PEAJE|AUTOPISTAS?|BICIMAD|BICING|ITV)\b/, "transport"],
  [/\b(FARMACIA|PARAFARMACIA|CLINICA|DENTAL|DENTISTA|HOSPITAL|OPTICA|FISIOTERAPIA|PODOLOG\w*|VETERINARI\w*)\b/, "health"],
  [/\b(COLEGIO|GUARDERIA|ESCUELA INFANTIL|UNIVERSIDAD|INSTITUTO(?! (DE )?(BELLEZA|ESTETICA|CAPILAR))|AMPA|COMEDOR ESCOLAR|LIBROS DE TEXTO)\b/, "education"],
  [/\b(AEAT|AGENCIA TRIBUTARIA|IMPUESTOS?|IVTM|DGT)\b/, "taxes"],
];
/** Also names of towns, shops and streets, so not on a card purchase. */
const ON_A_BILL: Rule[] = [[/\b(AYUNTAMIENTO|AJUNTAMENT|DIPUTACION|HACIENDA|IBI|TASAS?)\b/, "taxes"]];

const first = (rules: Rule[], text: string) => {
  for (const [pattern, label] of rules) {
    const word = pattern.exec(text)?.[0];
    if (word) return { word, label };
  }
  return null;
};
export const visitIn = (text: string): SpendingLabel | null => first(VISITS, text)?.label ?? null;
export const placeIn = (text: string, onACard = false): SpendingLabel | null => first(onACard ? PLACES : [...PLACES, ...ON_A_BILL], text)?.label ?? null;

/** The word that says which place it is, the same for a purchase and for its refund. */
export function placeWord(text: string): string | null {
  const word = (GROCERIES.exec(text) ?? FUEL.exec(text))?.[0] ?? first([...VISITS, ...PLACES, ...ON_A_BILL], text)?.word ?? null;
  return word === "AMZN" ? "AMAZON" : word;
}
