/**
 * Everyday places, and what kind of spending they are. Only for working out a
 * typical month: whether something is a bill is decided in recurring.ts. What
 * isn't here is asked about, never guessed.
 */
export type SpendingLabel =
  | "groceries" | "health" | "education" | "taxes" | "utilities" | "telecom" | "insurance" | "transport" | "community" | "social_security"
  | "restaurants" | "shopping" | "leisure" | "streaming" | "music" | "software" | "gym" | "fees" | "other_bills"
  | "own_transfers" | "loans";

export const ESSENTIAL_LABELS: ReadonlySet<SpendingLabel> = new Set(["groceries", "health", "education", "taxes", "utilities", "telecom", "insurance", "transport", "community", "social_security"]);

const PLACES: [RegExp, SpendingLabel][] = [
  [/\b(FARMACIA|PARAFARMACIA|CLINICA|DENTAL|DENTISTA|HOSPITAL|OPTICA|FISIOTERAPIA|PODOLOG\w*|VETERINARI\w*)\b/, "health"],
  [/\b(COLEGIO|GUARDERIA|ESCUELA INFANTIL|UNIVERSIDAD|INSTITUTO|AMPA|COMEDOR ESCOLAR|LIBROS DE TEXTO)\b/, "education"],
  [/\b(AEAT|AGENCIA TRIBUTARIA|HACIENDA|AYUNTAMIENTO|AJUNTAMENT|DIPUTACION|IMPUESTOS?|IBI|IVTM|DGT|TASAS?)\b/, "taxes"],
  [/\b(GLOVO|JUST ?EAT|UBER ?EATS|DELIVEROO|RESTAURANTES?|BAR|CAFE|CAFETERIA|CERVECERIA|TABERNA|MESON|ASADOR|PIZZERIA|PIZZA|TELEPIZZA|DOMINOS|BURGER|MCDONALD\w*|KFC|STARBUCKS|VIPS|GOIKO|FOSTERS|SUSHI|KEBAB|HELADERIA|100 ?MONTADITOS|RODILLA)\b/, "restaurants"],
  [/\b(METRO|EMT|TMB|RENFE|RODALIES|CERCANIAS|ALSA|AVANZA|AUTOBUS(ES)?|TAXI|CABIFY|UBER|BOLT|FREENOW|PARKING|APARCAMIENTO|PEAJE|AUTOPISTAS?|BICIMAD|BICING|ITV)\b/, "transport"],
  [/\b(ZARA|H ?& ?M|PRIMARK|MANGO|PULL ?& ?BEAR|BERSHKA|STRADIVARIUS|LEFTIES|DECATHLON|IKEA|LEROY MERLIN|AMAZON|AMZN|ALIEXPRESS|SHEIN|TEMU|EL CORTE INGLES|MEDIA ?MARKT|FNAC|PC ?COMPONENTES|CASA DEL LIBRO|DRUNI|PRIMOR|SEPHORA|KIABI|VINTED|WALLAPOP|TIGER|TEDI|ACTION|PRENATAL|SPRINGFIELD|CORTEFIEL|WOMENSECRET|OYSHO|PARFOIS|EBAY)\b/, "shopping"],
  [/\b(CINE|CINES|CINESA|YELMO|TICKETMASTER|ENTRADAS|TEATRO|MUSEO|BOOKING|AIRBNB|RYANAIR|VUELING|IBERIA|EASYJET|HOTEL|HOSTAL|CAMPING|EDREAMS|STEAM|PLAYSTATION|NINTENDO|XBOX|LOTERIAS?|PARQUE WARNER|PORT ?AVENTURA)\b/, "leisure"],
];

export const placeIn = (text: string): SpendingLabel | null => PLACES.find(([pattern]) => pattern.test(text))?.[1] ?? null;
