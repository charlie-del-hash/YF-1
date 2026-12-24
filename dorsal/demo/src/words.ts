/**
 * What the demo says that the app does not. Everything else on the screen comes
 * from lib/copy/es-ES.ts, because everything else on the screen is the app.
 */
export const words = {
  strip: 'Demo, con gente inventada',
  menu: 'Qué probar',
  aside: 'Esta demo es la app de verdad con gente inventada.',
  door: {
    pitch: 'Buscas un plan, te apuntas y luego os tomáis algo.',
    enter: 'Entrar',
    note: 'Es una demo: la app es la de verdad, la gente es inventada. Nada de lo que hagas sale de esta página.',
    nobody: 'Invitado',
  },
  calendar: 'En la app se abre el calendario del móvil con el plan ya puesto.',
  legal: 'Las páginas legales no están en la demo.',
  shareHere: 'En la demo, te lo enseñamos.',
  map: 'En la app, aquí mueves una chincheta por el mapa.',
  again: {
    title: 'Empezar la demo otra vez',
    body: 'En la app, aquí te descargas tus datos o borras la cuenta.',
    action: 'Empezar de cero',
  },

  greeting: (name: string, venue: string) =>
    `¡Bien, ${name}! Quedamos en ${venue}. Si llegas tarde, avisa por aquí.`,
  joiners: ['Me acabo de apuntar. ¿Hace falta llevar algo?', 'Yo también voy. ¡Qué ganas!'],
  answers: [
    'Perfecto, allí nos vemos.',
    'Yo llego cinco minutos antes.',
    'Genial. Llevo agua de sobra.',
    'Me viene bien.',
    'Hecho.',
    'Yo voy en metro, por si alguien quiere quedar antes.',
  ],
  answersToQuestions: [
    'Yo creo que sí.',
    'Buena pregunta. Por mí, sin problema.',
    'Sí, sin prisa.',
    'Que yo sepa, no hace falta.',
  ],

  /** The list beside the phone. Every line is a flow e2e/demo.spec.ts walks. */
  toTry: [
    { title: 'Apúntate a un plan', body: 'Arrastra la ficha a la derecha, o pulsa Me apunto.', to: '/planes' },
    { title: 'Escribe en el chat', body: 'Te contestan.', to: '/planes/jueves/chat' },
    { title: 'Crea tu propio plan', body: 'En unos segundos empieza a apuntarse gente.', to: '/planes/nuevo' },
    { title: 'Entra en lista de espera', body: 'El plan de pádel está completo, hasta que se cae alguien.', to: '/planes/padel' },
    { title: 'Cancela una semana', body: 'Tu plan fijo de los martes pregunta si es solo esta.', to: '/planes/fijo' },
    { title: 'Mira un enlace compartido', body: 'Lo que ve quien aún no tiene cuenta.', to: '/p/retiro' },
    { title: 'Date de alta desde cero', body: 'Las cuatro preguntas del principio.', to: '/alta' },
  ],
} as const;
