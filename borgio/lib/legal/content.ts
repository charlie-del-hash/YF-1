/**
 * Legal page drafts. They describe what the code actually does; a Spanish
 * lawyer must review them before launch (DECISIONS.md D24). Operator details
 * are visible [PLACEHOLDERS], never invented.
 */
import type { Locale } from "@/lib/i18n/types";

export type LegalDoc = { title: string; updated: string; sections: { heading: string; body: string[] }[] };
export type LegalKey = "privacy" | "terms" | "cookies" | "disclaimer";

const UPDATED = "2026-12-19";

const es: Record<LegalKey, LegalDoc> = {
  privacy: {
    title: "Política de privacidad",
    updated: UPDATED,
    sections: [
      {
        heading: "Quién es responsable",
        body: [
          "Responsable del tratamiento: [RAZÓN SOCIAL PENDIENTE], NIF [PENDIENTE], con domicilio en [DIRECCIÓN PENDIENTE]. Contacto de privacidad: [EMAIL DE PRIVACIDAD PENDIENTE].",
        ],
      },
      {
        heading: "Qué datos tratamos",
        body: [
          "Tu email (para entrar con enlace mágico) o, si usas Google, el email y nombre que Google comparte.",
          "Los datos de tu Pasaporte Financiero que escribes tú: ingresos, gastos, ahorro, deudas, objetivos y otros. Cada dato guarda su origen, su fecha y su nivel de verificación.",
          "Los documentos que subas (nóminas, declaración de la renta, extractos…), guardados de forma privada: solo tú puedes abrirlos.",
          "Si importas un extracto para buscar tus gastos, el archivo se lee en tu dispositivo: no se envía ni se guarda. Solo guardamos los datos que confirmas.",
          "Tus mensajes del chat, las misiones de los agentes, tus aprobaciones y el registro de actividad.",
          "Un identificador cifrado de tu IP (un hash con sal) solo para limitar abusos; no guardamos tu IP.",
        ],
      },
      {
        heading: "Para qué y con qué base legal",
        body: [
          "Para prestarte el servicio que pides (ejecución del contrato, art. 6.1.b RGPD): construir tu Pasaporte, calcular simulaciones y ejecutar las misiones que inicias.",
          "Compartir tu Pasaporte con un tercero solo ocurre con tu consentimiento explícito en cada ocasión (art. 6.1.a RGPD). En la v1 no hay terceros: el consentimiento queda registrado y no se envía nada.",
          "No vendemos tus datos, no hacemos publicidad y no usamos analítica que te rastree.",
        ],
      },
      {
        heading: "Quién más trata tus datos (encargados)",
        body: [
          "Supabase (base de datos, autenticación y almacenamiento de documentos), en la región de la UE de Fráncfort (Alemania).",
          "Vercel (alojamiento de la aplicación); el servidor de la aplicación funciona en Fráncfort (Alemania). [CLÁUSULAS PENDIENTES].",
          "Solo si está activada la protección anti-bots: Cloudflare Turnstile comprueba que eres una persona al pedir el enlace para entrar o al abrir la demo. [CLÁUSULAS PENDIENTES].",
          "Solo si está activada la función de redacción con IA: Anthropic recibe el texto de los mensajes del agente y las cifras ya calculadas para redactarlos de forma natural, y el texto de mensajes que las reglas no entienden para clasificarlos. Nunca decide cifras. [TRANSFERENCIA INTERNACIONAL Y GARANTÍAS PENDIENTES].",
        ],
      },
      {
        heading: "Cuánto tiempo",
        body: [
          "Mientras tengas cuenta. Al eliminarla se borran tu Pasaporte, documentos, misiones, chat y registro de actividad.",
          "Las sesiones de demo y sus datos de ejemplo se eliminan automáticamente a las 24 horas.",
          "La lista de espera se conserva hasta que abramos plazas o pidas la baja.",
        ],
      },
      {
        heading: "Tus derechos",
        body: [
          "Acceso y portabilidad: Ajustes → «Descargar mis datos» te da un JSON con todo.",
          "Supresión: Ajustes → «Eliminar cuenta» lo borra todo de verdad.",
          "Rectificación: puedes editar cualquier dato del Pasaporte.",
          "Oposición y limitación: escríbenos a [EMAIL DE PRIVACIDAD PENDIENTE].",
          "Puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).",
        ],
      },
      {
        heading: "Seguridad",
        body: [
          "Cada tabla tiene seguridad a nivel de fila: solo puedes leer tus propios datos. El registro de actividad no se puede editar ni borrar desde la aplicación. Los documentos se guardan en un almacenamiento privado por usuario.",
        ],
      },
    ],
  },
  terms: {
    title: "Términos de uso",
    updated: UPDATED,
    sections: [
      {
        heading: "Qué es Borgio",
        body: [
          "Borgio es una herramienta de organización e información financiera personal. Agentes de software te ayudan a entender tu situación, simulan escenarios y te proponen acciones que tú decides.",
        ],
      },
      {
        heading: "Qué no es",
        body: [
          "Borgio no es una entidad de crédito: no concede préstamos ni hipotecas.",
          "No presta asesoramiento de inversión ni servicios de inversión regulados, ni distribuye seguros.",
          "No custodia dinero ni mueve dinero en tu nombre.",
          "Las actividades reguladas, cuando existan, se harán a través de entidades autorizadas y siempre con tu aprobación previa.",
        ],
      },
      {
        heading: "Simulaciones y estimaciones",
        body: [
          "Las cifras son simulaciones calculadas con fórmulas probadas y supuestos visibles (tipos, financiación máxima, gastos de compra). No son ofertas ni garantías: cada entidad aplica sus propios criterios.",
        ],
      },
      {
        heading: "Tus aprobaciones",
        body: [
          "Ninguna acción relevante ocurre sin tu aprobación explícita. Puedes pausar todos los agentes en cualquier momento y retirar permisos a cada uno.",
        ],
      },
      {
        heading: "Uso aceptable",
        body: ["No uses Borgio para datos de terceros sin su permiso, ni para intentar acceder a datos de otras personas."],
      },
      {
        heading: "Precios",
        body: ["Los precios publicados son de acceso anticipado y pueden cambiar. En la versión actual no se cobra nada."],
      },
      {
        heading: "Responsabilidad, ley y contacto",
        body: [
          "[CLÁUSULA DE RESPONSABILIDAD PENDIENTE DE REVISIÓN LEGAL].",
          "Ley aplicable: española. [FUERO PENDIENTE].",
          "Contacto: [EMAIL DE CONTACTO PENDIENTE].",
        ],
      },
    ],
  },
  cookies: {
    title: "Cookies",
    updated: UPDATED,
    sections: [
      {
        heading: "Qué usamos",
        body: [
          "Cookies de sesión de Supabase (sb-…): mantienen tu sesión iniciada. Son estrictamente necesarias.",
          "borgio_locale: recuerda el idioma que eliges. Es una preferencia que pides tú.",
          "Si está activada la protección anti-bots, Cloudflare Turnstile hace una comprobación al pedir el enlace para entrar o al abrir la demo. Es estrictamente necesaria para la seguridad y no se usa para publicidad.",
          "Nada más: no hay analítica, publicidad ni seguimiento de terceros.",
        ],
      },
      {
        heading: "Por qué no hay banner",
        body: [
          "Las cookies esenciales no requieren consentimiento, y un banner sin nada que decidir solo enseña a cerrar banners sin leer. Si algún día añadimos analítica, pediremos tu consentimiento antes de cargarla y rechazar será tan fácil como aceptar.",
        ],
      },
    ],
  },
  disclaimer: {
    title: "Aviso: no es asesoramiento financiero",
    updated: UPDATED,
    sections: [
      {
        heading: "Información y simulación",
        body: [
          "Todo lo que ves en Borgio es información general y simulación basada en los datos que tú introduces. No es asesoramiento financiero, de inversión, fiscal ni legal personalizado.",
          "Los números los calculan funciones deterministas y probadas. La IA solo redacta y clasifica; nunca inventa cifras.",
        ],
      },
      {
        heading: "Actividades reguladas",
        body: [
          "Las hipotecas, la intermediación de crédito, la inversión y los seguros son actividades reguladas en España (Banco de España, CNMV, DGSFP). Cuando Borgio te conecte con un socio, será una entidad autorizada que podrás comprobar en el registro correspondiente.",
        ],
      },
    ],
  },
};

const en: Record<LegalKey, LegalDoc> = {
  privacy: {
    title: "Privacy policy",
    updated: UPDATED,
    sections: [
      { heading: "Who is responsible", body: ["Controller: [COMPANY NAME PENDING], tax ID [PENDING], address [ADDRESS PENDING]. Privacy contact: [PRIVACY EMAIL PENDING]."] },
      {
        heading: "What data we process",
        body: [
          "Your email (to sign in with a magic link) or, if you use Google, the email and name Google shares.",
          "The Financial Passport data you enter: income, spending, savings, debts, goals and more. Each figure records its source, date and verification level.",
          "Documents you upload (payslips, tax returns, statements…), stored privately: only you can open them.",
          "If you import a statement to find your bills, the file is read on your device: it isn't sent or stored. We only save the data you confirm.",
          "Your chat messages, the agents' missions, your approvals and the activity log.",
          "A salted hash of your IP, only to limit abuse; we don't store your IP.",
        ],
      },
      {
        heading: "Why, and on what legal basis",
        body: [
          "To provide the service you ask for (performance of a contract, GDPR art. 6.1.b): building your Passport, running simulations and the missions you start.",
          "Sharing your Passport with a third party only happens with your explicit consent each time (GDPR art. 6.1.a). In v1 there are no third parties: the consent is recorded and nothing is sent.",
          "We don't sell your data, don't advertise and don't use analytics that track you.",
        ],
      },
      {
        heading: "Who else processes your data (processors)",
        body: [
          "Supabase (database, authentication and document storage), in the EU region in Frankfurt (Germany).",
          "Vercel (application hosting); the application server runs in Frankfurt (Germany). [CLAUSES PENDING].",
          "Only if anti-bot protection is enabled: Cloudflare Turnstile checks that you're a person when you ask for a sign-in link or open the demo. [CLAUSES PENDING].",
          "Only if AI wording is enabled: Anthropic receives the text of agent messages and the already-computed figures to phrase them naturally, and the text of messages the rules don't recognise to classify them. It never decides figures. [INTERNATIONAL TRANSFER AND SAFEGUARDS PENDING].",
        ],
      },
      {
        heading: "How long",
        body: [
          "For as long as you have an account. Deleting it erases your Passport, documents, missions, chat and activity log.",
          "Demo sessions and their sample data are deleted automatically after 24 hours.",
          "The waitlist is kept until we open places or you ask to be removed.",
        ],
      },
      {
        heading: "Your rights",
        body: [
          "Access and portability: Settings → \"Download my data\" gives you a JSON file with everything.",
          "Erasure: Settings → \"Delete account\" really deletes everything.",
          "Rectification: you can edit any Passport figure.",
          "Objection and restriction: write to [PRIVACY EMAIL PENDING].",
          "You can complain to the Spanish Data Protection Agency (aepd.es).",
        ],
      },
      {
        heading: "Security",
        body: ["Every table has row-level security: you can only read your own data. The activity log can't be edited or deleted from the app. Documents are kept in private, per-user storage."],
      },
    ],
  },
  terms: {
    title: "Terms of use",
    updated: UPDATED,
    sections: [
      { heading: "What Borgio is", body: ["Borgio is a personal-finance organisation and information tool. Software agents help you understand your situation, simulate scenarios and propose actions you decide on."] },
      {
        heading: "What it isn't",
        body: [
          "Borgio is not a credit institution: it doesn't grant loans or mortgages.",
          "It doesn't provide investment advice or regulated investment services, or distribute insurance.",
          "It doesn't hold money or move money on your behalf.",
          "Regulated activities, when they exist, will go through authorised entities and always with your prior approval.",
        ],
      },
      { heading: "Simulations and estimates", body: ["Figures are simulations computed with tested formulas and visible assumptions (rates, maximum financing, purchase costs). They aren't offers or guarantees: each institution applies its own criteria."] },
      { heading: "Your approvals", body: ["No consequential action happens without your explicit approval. You can pause all agents at any time and withdraw permissions from each one."] },
      { heading: "Acceptable use", body: ["Don't use Borgio for other people's data without their permission, or to try to access other people's data."] },
      { heading: "Pricing", body: ["Published prices are early-access and may change. Nothing is charged in the current version."] },
      { heading: "Liability, law and contact", body: ["[LIABILITY CLAUSE PENDING LEGAL REVIEW].", "Governing law: Spanish. [JURISDICTION PENDING].", "Contact: [CONTACT EMAIL PENDING]."] },
    ],
  },
  cookies: {
    title: "Cookies",
    updated: UPDATED,
    sections: [
      {
        heading: "What we use",
        body: [
          "Supabase session cookies (sb-…): keep you signed in. Strictly necessary.",
          "borgio_locale: remembers the language you choose. A preference you ask for.",
          "If anti-bot protection is enabled, Cloudflare Turnstile runs a check when you ask for a sign-in link or open the demo. It is strictly necessary for security and isn't used for advertising.",
          "Nothing else: no analytics, advertising or third-party tracking.",
        ],
      },
      {
        heading: "Why there's no banner",
        body: ["Essential cookies don't need consent, and a banner with nothing to decide only teaches people to dismiss banners unread. If we ever add analytics, we'll ask before loading it, and rejecting will be as easy as accepting."],
      },
    ],
  },
  disclaimer: {
    title: "Notice: not financial advice",
    updated: UPDATED,
    sections: [
      {
        heading: "Information and simulation",
        body: [
          "Everything in Borgio is general information and simulation based on the data you enter. It isn't personalised financial, investment, tax or legal advice.",
          "Numbers are computed by deterministic, tested functions. AI only phrases and classifies; it never invents figures.",
        ],
      },
      {
        heading: "Regulated activities",
        body: ["Mortgages, credit intermediation, investing and insurance are regulated in Spain (Banco de España, CNMV, DGSFP). When Borgio connects you with a partner, it will be an authorised entity you can check in the relevant register."],
      },
    ],
  },
};

export function legalDoc(key: LegalKey, locale: Locale): LegalDoc {
  return (locale === "en" ? en : es)[key];
}
