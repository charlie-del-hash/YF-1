/**
 * Common companies in Spanish statements, and what kind of bill they send.
 * Plain rules, written by hand: the first that fits wins. The text is upper
 * case and without accents (see `upper` in recurring.ts).
 */
import { startsEssential, type CostCategory } from "../savings/usual-bills";

export type Company = { name: string; category: CostCategory; essential: boolean };
/** The last one is for memberships in a category that's otherwise hard to give up. */
type Rule = [RegExp, string, CostCategory, false?];

const RULES: Rule[] = [
  // Subscriptions of shops that also sell other things: before the shops.
  [/\b(AMAZON|AMZN) ?PRIME\b/, "Amazon Prime", "shopping"],
  [/\bPRIME ?VIDEO\b/, "Prime Video", "streaming"],
  [/\bUBER ?ONE\b/, "Uber One", "transport", false],
  [/\bGLOVO ?PRIME\b/, "Glovo Prime", "delivery"],
  [/\bAPPLE ?MUSIC\b/, "Apple Music", "music"],
  [/\bYOU ?TUBE ?(PREMIUM|MUSIC)\b|GOOGLE ?\*? ?YOU ?TUBE/, "YouTube Premium", "streaming"],
  [/\bGOOGLE ?\*? ?(ONE|STORAGE)\b/, "Google One", "software"],

  [/\bNETFLIX\b/, "Netflix", "streaming"],
  [/\bHBO ?MAX\b|\bHBOMAX\b|\bHELP ?MAX\b/, "HBO Max", "streaming"],
  [/\bDISNEY ?(PLUS|\+)/, "Disney+", "streaming"],
  [/\bDAZN\b/, "DAZN", "streaming"],
  [/\bFILMIN\b/, "Filmin", "streaming"],
  [/\bSKY ?SHOWTIME\b/, "SkyShowtime", "streaming"],
  [/\bCRUNCHYROLL\b/, "Crunchyroll", "streaming"],
  [/\bSPOTIFY\b/, "Spotify", "music"],
  [/\bAUDIBLE\b/, "Audible", "music"],
  [/\bDEEZER\b/, "Deezer", "music"],
  [/\bTIDAL\b/, "Tidal", "music"],
  [/\bAPPLE ?\.? ?COM ?\/? ?BILL\b|\bICLOUD\b|\bITUNES\b/, "Apple", "software"],
  [/\bDROPBOX\b/, "Dropbox", "software"],
  [/\bMICROSOFT ?\*? ?(365|OFFICE|STORE)?\b|\bMSFT\b/, "Microsoft", "software"],
  [/\bADOBE\b/, "Adobe", "software"],
  [/\bOPENAI\b|\bCHATGPT\b/, "ChatGPT", "software"],
  [/\bCANVA\b/, "Canva", "software"],
  [/\bNOTION ?LABS\b/, "Notion", "software"],
  [/\bNORDVPN\b/, "NordVPN", "software"],

  [/\bBASIC ?-? ?FIT\b/, "Basic-Fit", "gym"],
  [/\bMC ?FIT\b/, "McFit", "gym"],
  [/\bVIVA ?GYM\b/, "VivaGym", "gym"],
  [/\bALTAFIT\b/, "Altafit", "gym"],
  [/\bSYNERGYM\b/, "Synergym", "gym"],
  [/\bANYTIME ?FITNESS\b/, "Anytime Fitness", "gym"],
  [/\bDREAMFIT\b/, "Dreamfit", "gym"],
  [/\bGO ?FIT\b/, "GO fit", "gym"],

  [/\bO2 ?(FIBRA|ONLINE|MOVIL|TELEFONICA)\b/, "O2", "telecom"],
  [/\bMOVISTAR\b|\bTELEFONICA\b/, "Movistar", "telecom"],
  [/\bVODAFONE\b/, "Vodafone", "telecom"],
  [/\bORANGE ?(ESPAGNE|ESPANA|S\.?A|SPAIN)/, "Orange", "telecom"],
  [/\bJAZZTEL\b/, "Jazztel", "telecom"],
  [/\bYOIGO\b|\bXFERA\b/, "Yoigo", "telecom"],
  [/\bMAS ?MOVIL\b/, "MásMóvil", "telecom"],
  [/\bPEPE ?(PHONE|MOBILE|ENERGY)\b/, "Pepephone", "telecom"],
  [/\bLOWI\b/, "Lowi", "telecom"],
  [/\bDIGI ?(SPAIN|MOBIL|TELECOM)/, "Digi", "telecom"],
  [/\bSIMYO\b/, "Simyo", "telecom"],
  [/\bFINETWORK\b/, "Finetwork", "telecom"],
  [/\bEUSKALTEL\b/, "Euskaltel", "telecom"],

  [/\bIBERDROLA\b|\bCURENERGIA\b/, "Iberdrola", "utilities"],
  [/\bENDESA\b|\bENERGIA ?XXI\b/, "Endesa", "utilities"],
  [/\bNATURGY\b|\bCOMERCIALIZADORA REGULADA\b/, "Naturgy", "utilities"],
  [/\bREPSOL ?(COMERCIALIZADORA|ELECTRICIDAD|LUZ)/, "Repsol", "utilities"],
  [/\bTOTAL ?ENERGIES\b/, "TotalEnergies", "utilities"],
  [/\bHOLALUZ\b/, "Holaluz", "utilities"],
  [/\bOCTOPUS ?ENERGY\b/, "Octopus Energy", "utilities"],
  [/\bPLENITUDE\b/, "Plenitude", "utilities"],
  [/\bEDP ?(ENERGIA|COMERCIAL|CLIENTES|ESPANA)/, "EDP", "utilities"],
  [/\bCANAL DE ISABEL\b|\bCANAL ISABEL\b/, "Canal de Isabel II", "utilities"],
  [/\bAQUALIA\b/, "Aqualia", "utilities"],
  [/\bAIGUES DE BARCELONA\b/, "Aigües de Barcelona", "utilities"],

  [/\bMAPFRE\b/, "Mapfre", "insurance"],
  [/\bMUTUA MADRILENA\b/, "Mutua Madrileña", "insurance"],
  [/\bLINEA DIRECTA\b/, "Línea Directa", "insurance"],
  [/\bALLIANZ\b/, "Allianz", "insurance"],
  [/\bAXA ?(SEGUROS|AURORA|SEGURIDAD)/, "AXA", "insurance"],
  [/\bGENERALI\b/, "Generali", "insurance"],
  [/\bZURICH ?(INSURANCE|SEGUROS|VIDA)/, "Zurich", "insurance"],
  [/\bSANITAS\b/, "Sanitas", "insurance"],
  [/\bADESLAS\b|\bSEGURCAIXA\b/, "Adeslas", "insurance"],
  [/\bDKV\b/, "DKV", "insurance"],
  [/\bASISA\b/, "Asisa", "insurance"],
  [/\bSANTA ?LUCIA\b.*\bSEGUR|\bSANTALUCIA\b/, "Santalucía", "insurance"],
  [/\bOCASO\b/, "Ocaso", "insurance"],
  [/\bPELAYO\b.*\b(SEGUR|MUTUA)|\bPELAYO MUTUA\b/, "Pelayo", "insurance"],
  [/\bCATALANA OCCIDENTE\b/, "Catalana Occidente", "insurance"],
  [/\bREALE ?(SEGUROS|SEGURIDAD)/, "Reale", "insurance"],
  [/\bVERTI\b/, "Verti", "insurance"],

  [/\bRENFE\b/, "Renfe", "transport"],
  [/\bCONSORCIO (REGIONAL )?(DE )?TRANSPORTES\b|\bCRTM\b/, "Consorcio de Transportes", "transport"],
];

/** Where people go again and again, never a bill, even if two receipts happen to match. */
export const GROCERIES = /\b(MERCADONA|CARREFOUR|LIDL|ALDI|ALCAMPO|CONSUM|EROSKI|AHORRAMAS|HIPERCOR|SUPERCOR|BONPREU|CONDIS|CAPRABO|GADIS|FROIZ|BM SUPERMERCADOS|SUPERMERCADOS?|SUPERMERCAT|SUPERSOL|HIPER ?DINO|LA PLAZA DE DIA|DIA %|FRUTERIA|PANADERIA|CARNICERIA|PESCADERIA)\b/;
export const FUEL = /\b(CEPSA|MOEVE|GALP|SHELL|BALLENOIL|PETROPRIX|PLENOIL|GASOLINERA|ESTACION DE SERVICIO|E ?S REPSOL|BP OIL)\b/;

/** For companies we don't know, what the words themselves say. */
const WORDS: [RegExp, CostCategory][] = [
  [/\b(GIMNASIO|GYM|FITNESS|PILATES|YOGA|CROSSFIT|CLUB DEPORTIVO|POLIDEPORTIVO)\b/, "gym"],
  [/\b(SEGURO|SEGUROS|INSURANCE|POLIZA)\b/, "insurance"],
  [/\b(ENERGIA|ELECTRICIDAD|ELECTRICA|GAS NATURAL|AGUAS|AIGUES)\b/, "utilities"],
  [/\b(TELECOM|TELECOMUNICACIONES|FIBRA)\b/, "telecom"],
  [/\b(PARKING|APARCAMIENTO|GARAJE|AUTOBUSES|METRO)\b/, "transport"],
];

export function companyIn(text: string): Company | null {
  for (const [pattern, name, category, essential] of RULES) if (pattern.test(text)) return { name, category, essential: essential ?? startsEssential(category) };
  return null;
}

export const categoryOf = (text: string): CostCategory => WORDS.find(([pattern]) => pattern.test(text))?.[1] ?? "other";

/** The most common first names in Spain. A bill from someone called this isn't from a company. */
const FIRST_NAMES = new Set(
  "ADRIAN AGUSTIN AINHOA AITOR ALBA ALBERTO ALEJANDRA ALEJANDRO ALEX ALFONSO ALFREDO ALICIA ALVARO AMPARO ANA ANDREA ANDRES ANGEL ANGELA ANGELES ANTONIA ANTONIO ARTURO ASUNCION AURORA BEATRIZ BEGONA BLANCA BORJA CARLA CARLOS CARMEN CAROLINA CATALINA CELIA CESAR CLAUDIA CONCEPCION CONSUELO CRISTIAN CRISTINA DANIEL DANIELA DAVID DIEGO DOLORES EDUARDO ELENA EMILIA EMILIO ENCARNACION ENRIQUE ERNESTO ESPERANZA ESTEBAN ESTHER EVA FATIMA FELIPE FELIX FERNANDO FRANCISCA FRANCISCO GABRIEL GEMMA GERARDO GLORIA GONZALO GREGORIO GUILLERMO HECTOR HUGO IGNACIO IKER INES INMACULADA IRENE ISAAC ISABEL ISMAEL IVAN JAIME JAVIER JESUS JOAN JOAQUIN JOHN JORDI JORGE JOSE JOSEFA JOSEP JUAN JUANA JULIA JULIAN JULIO LAIA LAURA LEO LORENA LORENZO LOURDES LUCAS LUCIA LUIS LUISA MANUEL MANUELA MARC MARCOS MARGARITA MARIA MARINA MARIO MARTA MARTI MARTIN MATEO MERCEDES MIGUEL MIREIA MOHAMED MOHAMMED MONICA MONTSERRAT NATALIA NEREA NICOLAS NOELIA NURIA OLGA OSCAR PABLO PATRICIA PAU PAULA PEDRO PILAR RAFAEL RAFAELA RAMON RAQUEL RAUL REMEDIOS RICARDO ROBERTO ROCIO RODRIGO ROSA ROSARIO RUBEN SALVADOR SAMUEL SANDRA SANTIAGO SARA SERGIO SILVIA SOFIA SONIA SUSANA TERESA TOMAS VERONICA VICENTE VICTOR VICTORIA XAVIER YOLANDA".split(" "),
);
const COMPANY_MARK = /\b(S ?L ?U?|S ?A ?U?|S ?COOP|SOCIEDAD|COMUNIDAD|CDAD|COLEGIO|ESCUELA|CLINICA|CENTRO|CLUB|FARMACIA|TALLER(ES)?|RESTAURANTE|BAR|ASOCIACION|FUNDACION|AYUNTAMIENTO|GESTORIA|ACADEMIA|HERMANOS|HNOS|INMOBILIARIA|SERVICIOS|LIMITED|LTD|GMBH)\b/;

/** "GARCIA LOPEZ JOSE" and "JOSE GARCIA" are people; "BAR JOSE" and "TALLERES GARCIA SL" aren't. */
export function looksLikePerson(text: string): boolean {
  if (COMPANY_MARK.test(text)) return false;
  const words = text.split(" ").filter(Boolean);
  return words.length >= 2 && words.length <= 6 && words.some((w) => FIRST_NAMES.has(w));
}
