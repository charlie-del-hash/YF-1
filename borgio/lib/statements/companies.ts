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
  [/\bMOVISTAR\b(?! (ARENA|PROSEGUR))|\bTELEFONICA\b/, "Movistar", "telecom"],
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

  [/\b(EMASESA|EMASA|HIDRALIA|GLOBAL OMNIUM|AGBAR|FACSA|EMASAGRA|EMUASA)\b/, "Agua", "utilities"],
  [/\bVIDA ?CAIXA\b/, "VidaCaixa", "insurance"],
  [/\bNATIONALE NEDERLANDEN\b/, "Nationale-Nederlanden", "insurance"],
  [/\bSEGUROS BILBAO\b/, "Seguros Bilbao", "insurance"],
  [/\b(VERISURE|SECURITAS DIRECT)\b/, "Verisure", "other"],
  [/\bPROSEGUR\b/, "Prosegur", "other"],
  [/\b(UNICEF)\b/, "Unicef", "other"],
  [/\bCRUZ ROJA\b/, "Cruz Roja", "other"],
  [/\bMEDICOS SIN FRONTERAS\b/, "Médicos Sin Fronteras", "other"],
  [/\bSAVE THE CHILDREN\b/, "Save the Children", "other"],
  [/\bOXFAM\b/, "Oxfam Intermón", "other"],
  [/\bACNUR\b/, "ACNUR", "other"],
  [/\bGREENPEACE\b/, "Greenpeace", "other"],
  [/\b(SUSCRIPCION|DIARIO|EDICIONES)\b.*\bEL PAIS\b|\bEL PAIS (DIGITAL|SUSCRIPCION)/, "El País", "other"],
  [/\b(SUSCRIPCION|DIARIO|EDICIONES)\b.*\bEL MUNDO\b|\bEL MUNDO (DIGITAL|SUSCRIPCION)/, "El Mundo", "other"],
  [/\b(SUSCRIPCION|DIARIO|EDICIONES)\b.*\bLA VANGUARDIA\b|\bLA VANGUARDIA (DIGITAL|SUSCRIPCION)/, "La Vanguardia", "other"],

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
  [/\bPELAYO( SEGUROS)?$/, "Pelayo", "insurance"],
  [/\bEDP\b/, "EDP", "utilities"],
  [/\bREPSOL\b/, "Repsol", "utilities"],
  [/\bEL PAIS\b/, "El País", "other"],
  [/\bEL MUNDO\b/, "El Mundo", "other"],
  [/\bLA VANGUARDIA\b/, "La Vanguardia", "other"],
];
/** Or when they're all there is. Not Repsol, which is petrol too, nor Pelayo, who is also a person. */
export const ALONE = /^(ORANGE|DIGI|O2|AXA|ZURICH|REALE|EDP)( ESPANA| SPAIN| ESPAGNE)?$/;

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

/** Some people only have one of these: another for other money may be the same one with an old price. */
export const USUALLY_ONE: ReadonlySet<string> = new Set(["telecom", "utilities", "gym", "loan"]);

/** What people can't just stop paying, even if it has no category of its own. */
export const NEEDED = /\b(COLEGIO|ESCUELA|GUARDERIA|INSTITUTO|UNIVERSIDAD|COMEDOR|AYUNTAMIENTO|AJUNTAMENT|DIPUTACION|IBI)\b/;
/** Places people go to. Buying there every month doesn't make it a bill. */
export const VISITS = /\b(FARMACIA|OPTICA|CLINICA|HOSPITAL|RESTAURANTE|BAR|CAFETERIA|HOTEL|LIBRERIA|PELUQUERIA|TIENDA|TALLER|TALLERES)\b/;

export const categoryOf = (text: string): CostCategory => WORDS.find(([pattern]) => pattern.test(text))?.[1] ?? "other";

/**
 * Whose bill it is, when we don't know the company. No list of names is ever
 * complete, so nothing is shown that isn't known to be a company's:
 * the words before "SL" or "SA", or just the word that says what it is
 * ("Garaje", "Colegio"), without whatever comes around it.
 */
const BUSINESS = new Set(
  "COLEGIO ESCUELA GUARDERIA INSTITUTO UNIVERSIDAD ACADEMIA AUTOESCUELA COMEDOR CLINICA HOSPITAL FARMACIA OPTICA DENTAL CLUB TALLER TALLERES RESTAURANTE BAR CAFETERIA HOTEL ASOCIACION FUNDACION AYUNTAMIENTO AJUNTAMENT DIPUTACION GESTORIA ASESORIA INMOBILIARIA LIBRERIA EDITORIAL PELUQUERIA ESTUDIO TIENDA ALARMAS PARKING GARAJE TRASTERO GIMNASIO GYM FITNESS PILATES YOGA CROSSFIT TELECOM TELECOMUNICACIONES ENERGIA ELECTRICIDAD AGUAS AIGUES SEGURO SEGUROS MUTUA".split(" "),
);
/** "SA" is also a surname ("Ana Sa Costa"), so it only counts at the very end. */
const LEGAL_FORM = /^(.*?) (SLU?|SLL|SAU|SCOOP|LTD|LIMITED|GMBH|INC|BV)( .*)?$|^(.*) SA$/;
/** What comes after these is a person. */
const WHO = new Set("ALUMNO ALUMNA SOCIO SOCIA TITULAR INQUILINO INQUILINA AGENTE PACIENTE CLIENTE ABONADO HIJO HIJA SR SRA DON DONA NOMBRE".split(" "));

const FIRST_NAMES = new Set(
  (
    "ADRIAN AGUSTIN AHMED AINARA AINHOA AINOA AITANA AITOR ALBA ALBERT ALBERTO ALEJANDRA ALEJANDRO ALEIX ALEX ALFONSO ALFREDO ALICIA ALMUDENA ALVARO AMAIA AMAYA AMPARO ANA ANDER ANDREA ANDREI ANDRES ANGEL ANGELA ANGELES ANNA ANTON ANTONIA ANTONIO ARANTXA ARIADNA ARNAU ARTURO ASIER ASUNCION AURORA BEATRIZ BEGONA BELEN BENITO BERNARDO BERTA BLANCA BORJA BRUNO CANDELA CARLA CARLES CARLOS CARLOTA CARME CARMEN CAROLINA CATALINA CELIA CESAR CHRISTIAN CLARA CLAUDIA CONCEPCION CONSUELO CRISTIAN CRISTINA CRISTOBAL DANIEL DANIELA DAVID DIANA DIEGO DOLORES DOMINGO EDUARDO ELENA ELISA ELOY EMILIA EMILIO EMMA ENCARNACION ENEKO ENRIC ENRIQUE ERIC ERIK ERNESTO ESPERANZA ESTEBAN ESTEFANIA ESTHER EUGENIA EUGENIO EVA FATIMA FELIPE FELIX FERNANDA FERNANDO FERRAN FRANCESC FRANCISCA FRANCISCO GABRIEL GABRIELA GEMMA GERARD GERARDO GLORIA GONZALO GORKA GREGORIO GUILLEM GUILLERMO HECTOR HUGO IGNACIO IKER INES INMACULADA INAKI IRATXE IRENE IRIA ISAAC ISABEL ISMAEL IVAN IZASKUN JAIME JAUME JAVIER JESUS JOAN JOAQUIN JON JORDI JORGE JOSE JOSEBA JOSEFA JOSEP JOSU JUAN JUANA JUDITH JULIA JULIAN JULIO JUSTO KARIM KOLDO LAIA LARA LAURA LEIRE LEO LEONOR LEYRE LIDIA LLUIS LORENA LORENZO LOURDES LUCAS LUCIA LUIS LUISA LUZ MACARENA MANUEL MANUELA MAR MARC MARCELINO MARCOS MARGARITA MARIA MARIAN MARIANO MARINA MARIO MARISA MARISOL MARTA MARTI MARTIN MARTINA MATEO MATILDE MERCE MERCEDES MIGUEL MIHAI MIKEL MIQUEL MIREIA MIREN MIRIAM MOHAMED MOHAMMED MONICA MONTSERRAT NATALIA NEREA NEUS NICOLAS NOA NOELIA NURIA OIHANE OLGA ORIOL OSCAR PABLO PALOMA PAQUITA PATRICIA PAU PAULA PEDRO PERE PILAR POL RAFAEL RAFAELA RAMON RAQUEL RAUL REMEDIOS RICARD RICARDO ROBERTO ROCIO RODRIGO ROGER ROSA ROSARIO RUBEN SALVADOR SAMUEL SANDRA SANTIAGO SARA SARAY SERGI SERGIO SILVIA SOFIA SOLEDAD SONIA SUSANA TAMARA TANIA TERESA TOMAS TRINIDAD UNAI VALENTIN VANESA VERONICA VICENTE VICTOR VICTORIA VIRGINIA XABIER XAVIER YAIZA YERAY YOLANDA YOUSSEF ZOE"
  ).split(" "),
);

/** The words up to the first that could be someone's. "San Juan" and "Santa Ana" are places. */
export function beforePeople(words: string[]): string[] {
  const at = words.findIndex((w, i) => WHO.has(w) || (FIRST_NAMES.has(w) && !["SAN", "SANTA", "STA"].includes(words[i - 1] ?? "")));
  return at === -1 ? words : words.slice(0, at);
}

/** Whether a name is only words that say what it is ("Seguro"), so it could be anyone's. */
export const isGeneric = (words: string[]) => words.every((w) => BUSINESS.has(w));

/** What can be shown of a business we don't know, or null if nothing says it's one. `words` turns text into the words that count. */
export function businessIn(text: string, words: (text: string) => string[]): string[] | null {
  if (/\b(ALQUILER|RENTA)\b/.test(text)) return null; // The landlord is usually in the text too.
  const joined = text.replace(/\bS L U\b/g, "SLU").replace(/\bS L L\b/g, "SLL").replace(/\bS L\b/g, "SL").replace(/\bS A U\b/g, "SAU").replace(/\bS A\b/g, "SA");
  const legal = LEGAL_FORM.exec(joined.replace(/( [^ ]*\d[^ ]*)+$/, ""));
  if (legal) {
    const name = beforePeople(words(legal[1] ?? legal[4]));
    return name.length > 0 ? name : null; // "Juan García SL" is someone too.
  }
  const said = words(text).filter((w) => BUSINESS.has(w));
  return said.length > 0 ? said : null;
}

/** Belonging to a union, a party or a church says something about someone. It's left for them to name. */
export const PRIVATE = /\b(SINDICATO|SINDICAL|CCOO|UGT|CSIF|USO|CGT|CNT|ELA|LAB|SATSE|PARTIDO|AFILIAD[OA]S?|MILITANTE|PARROQUIA|IGLESIA|DIOCESIS|ARZOBISPADO|MEZQUITA|SINAGOGA|CARITAS|COFRADIA|HERMANDAD)\b/;
