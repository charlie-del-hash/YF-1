/**
 * Common companies in Spanish statements, and what kind of bill they send.
 * Plain rules, written by hand: the first that fits wins. The text is upper
 * case, without accents or punctuation (see text.ts).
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

  [/\bCOFIDIS\b/, "Cofidis", "loan"],
  [/\bCETELEM\b/, "Cetelem", "loan"],
  [/\bSANTANDER CONSUMER\b/, "Santander Consumer", "loan"],
  [/\bBANKINTER CONSUMER\b/, "Bankinter Consumer Finance", "loan"],
  [/\bFINANCIERA EL CORTE INGLES\b/, "Financiera El Corte Inglés", "loan"],
  [/\b(VOLKSWAGEN|RENAULT|TOYOTA|BMW|MERCEDES BENZ|PSA|STELLANTIS) FINANC/, "Financiación del coche", "loan"],

  [/\bRENFE\b/, "Renfe", "transport"],
  [/\bCONSORCIO (REGIONAL )?(DE )?TRANSPORTES\b|\bCRTM\b/, "Consorcio de Transportes", "transport"],
];

/** Short names that only mean the company on a direct debit: there are bars called Orange. */
const ON_A_BILL: Rule[] = [
  [/\bORANGE\b/, "Orange", "telecom"],
  [/\bDIGI\b/, "Digi", "telecom"],
  [/\bO2\b/, "O2", "telecom"],
  [/\bAXA\b/, "AXA", "insurance"],
  [/\bZURICH\b/, "Zurich", "insurance"],
  [/\bREALE\b/, "Reale", "insurance"],
  [/\bPELAYO\b/, "Pelayo", "insurance"],
  [/\bEDP\b/, "EDP", "utilities"],
  [/\bREPSOL\b/, "Repsol", "utilities"],
];

/** People buy from these now and then, so two charges a month apart mean nothing. */
export const NOW_AND_THEN = /\b(RENFE|PAYPAL|KLARNA|MICROSOFT|MSFT|APPLE|ITUNES)\b/;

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

export function companyIn(text: string, onABill = false): Company | null {
  for (const [pattern, name, category, essential] of onABill ? [...RULES, ...ON_A_BILL] : RULES) if (pattern.test(text)) return { name, category, essential: essential ?? startsEssential(category) };
  return null;
}

/** What people can't just stop paying, even if it has no category of its own. */
export const NEEDED = /\b(COLEGIO|ESCUELA|GUARDERIA|INSTITUTO|UNIVERSIDAD|COMEDOR|AYUNTAMIENTO|AJUNTAMENT|DIPUTACION|IBI)\b/;
/** Places people go to. Buying there every month doesn't make it a bill. */
export const VISITS = /\b(FARMACIA|OPTICA|CLINICA|HOSPITAL|RESTAURANTE|BAR|CAFETERIA|HOTEL|LIBRERIA|PELUQUERIA|TIENDA|TALLER|TALLERES)\b/;

export const categoryOf = (text: string): CostCategory => WORDS.find(([pattern]) => pattern.test(text))?.[1] ?? "other";

/**
 * Whose bill it is, when we don't know the company. No list of names is ever
 * complete, so it works the other way round: something has to say that it's a
 * business. A first name before that word ("JUAN GARCIA ... CENTRO") cancels it.
 */
const LEGAL_FORM = /(?<!\bDE )\b(S ?L ?U?|S ?L ?L|S ?A ?U?|S ?COOP|S ?C ?P|LIMITED|LTD|GMBH|INC|B ?V)$|(?<!\bDE )\b(SL|SLU|SA|SAU|S L U|S A U|S L|S A)\b/;
const BUSINESS =
  /\b(COLEGIO|ESCUELA|GUARDERIA|INSTITUTO|UNIVERSIDAD|ACADEMIA|AUTOESCUELA|CLINICA|HOSPITAL|FARMACIA|OPTICA|DENTAL|CLUB|TALLER|TALLERES|RESTAURANTE|BAR|CAFETERIA|HOTEL|ASOCIACION|FUNDACION|AYUNTAMIENTO|AJUNTAMENT|DIPUTACION|GESTORIA|ASESORIA|INMOBILIARIA|HERMANOS|HNOS|LIBRERIA|EDITORIAL|PELUQUERIA|ESTUDIO|TIENDA|CENTRO DEPORTIVO|CENTRO MEDICO|ALARMAS|SEGURIDAD|PARKING|GARAJE|GIMNASIO|GYM|FITNESS|PILATES|YOGA|CROSSFIT|TELECOM|TELECOMUNICACIONES|ENERGIA|ELECTRICIDAD|AGUAS|AIGUES|SEGUROS?|MUTUA)\b/;

const FIRST_NAMES = new Set(
  (
    "ADRIAN AGUSTIN AHMED AINARA AINHOA AINOA AITANA AITOR ALBA ALBERT ALBERTO ALEJANDRA ALEJANDRO ALEIX ALEX ALFONSO ALFREDO ALICIA ALMUDENA ALVARO AMAIA AMAYA AMPARO ANA ANDER ANDREA ANDREI ANDRES ANGEL ANGELA ANGELES ANNA ANTON ANTONIA ANTONIO ARANTXA ARIADNA ARNAU ARTURO ASIER ASUNCION AURORA BEATRIZ BEGONA BELEN BENITO BERNARDO BERTA BLANCA BORJA BRUNO CANDELA CARLA CARLES CARLOS CARLOTA CARME CARMEN CAROLINA CATALINA CELIA CESAR CHRISTIAN CLARA CLAUDIA CONCEPCION CONSUELO CRISTIAN CRISTINA CRISTOBAL DANIEL DANIELA DAVID DIANA DIEGO DOLORES DOMINGO EDUARDO ELENA ELISA ELOY EMILIA EMILIO EMMA ENCARNACION ENEKO ENRIC ENRIQUE ERIC ERIK ERNESTO ESPERANZA ESTEBAN ESTEFANIA ESTHER EUGENIA EUGENIO EVA FATIMA FELIPE FELIX FERNANDA FERNANDO FERRAN FRANCESC FRANCISCA FRANCISCO GABRIEL GABRIELA GEMMA GERARD GERARDO GLORIA GONZALO GORKA GREGORIO GUILLEM GUILLERMO HECTOR HUGO IGNACIO IKER INES INMACULADA INAKI IRATXE IRENE IRIA ISAAC ISABEL ISMAEL IVAN IZASKUN JAIME JAUME JAVIER JESUS JOAN JOAQUIN JON JORDI JORGE JOSE JOSEBA JOSEFA JOSEP JOSU JUAN JUANA JUDITH JULIA JULIAN JULIO JUSTO KARIM KOLDO LAIA LARA LAURA LEIRE LEO LEONOR LEYRE LIDIA LLUIS LORENA LORENZO LOURDES LUCAS LUCIA LUIS LUISA LUZ MACARENA MANUEL MANUELA MAR MARC MARCELINO MARCOS MARGARITA MARIA MARIAN MARIANO MARINA MARIO MARISA MARISOL MARTA MARTI MARTIN MARTINA MATEO MATILDE MERCE MERCEDES MIGUEL MIHAI MIKEL MIQUEL MIREIA MIREN MIRIAM MOHAMED MOHAMMED MONICA MONTSERRAT NATALIA NEREA NEUS NICOLAS NOA NOELIA NURIA OIHANE OLGA ORIOL OSCAR PABLO PALOMA PAQUITA PATRICIA PAU PAULA PEDRO PERE PILAR POL RAFAEL RAFAELA RAMON RAQUEL RAUL REMEDIOS RICARD RICARDO ROBERTO ROCIO RODRIGO ROGER ROSA ROSARIO RUBEN SALVADOR SAMUEL SANDRA SANTIAGO SARA SARAY SERGI SERGIO SILVIA SOFIA SOLEDAD SONIA SUSANA TAMARA TANIA TERESA TOMAS TRINIDAD UNAI VALENTIN VANESA VERONICA VICENTE VICTOR VICTORIA VIRGINIA XABIER XAVIER YAIZA YERAY YOLANDA YOUSSEF ZOE"
  ).split(" "),
);

/** Whether the text says it's a business, and not a person who happens to be in it. */
export function saysBusiness(text: string): boolean {
  if (/\b(ALQUILER|RENTA)\b/.test(text)) return false; // The landlord is usually in the text too.
  if (LEGAL_FORM.test(text)) return true;
  const word = BUSINESS.exec(text);
  if (!word) return false;
  const before = text.slice(0, word.index).split(" ");
  return !before.some((w) => FIRST_NAMES.has(w));
}
export const hasFirstName = (words: string[]) => words.length >= 2 && words.some((w) => FIRST_NAMES.has(w));

/** Belonging to a union, a party or a church says something about someone. It's left for them to name. */
export const PRIVATE = /\b(SINDICATO|SINDICAL|CCOO|UGT|CSIF|USO|CGT|CNT|ELA|LAB|SATSE|PARTIDO|AFILIAD[OA]S?|MILITANTE|PARROQUIA|IGLESIA|DIOCESIS|ARZOBISPADO|MEZQUITA|SINAGOGA|CARITAS|COFRADIA|HERMANDAD)\b/;
