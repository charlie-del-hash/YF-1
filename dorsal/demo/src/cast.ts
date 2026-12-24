import type { VenueOption } from '@/features/plans/queries';

/** Nobody here exists. */
export interface Extra {
  name: string;
  dorsal: number;
  plans: number;
  attendancePct: number | null;
  photo: string | null;
}

const SKIN = ['#f2c9a5', '#e0a878', '#b97a4e', '#8a5636'];
const HAIR = ['#2b1d14', '#5b3a21', '#a8662c', '#d9b36a', '#8d8d8d'];
const SHIRT = ['#17794a', '#c2410c', '#0a4569', '#7c3f8c', '#b8860b', '#40566b'];

/** A flat portrait, so that nobody real had to pose for a made-up profile. */
function portrait(i: number, long: boolean): string {
  const skin = SKIN[(i * 3) % SKIN.length];
  const hair = HAIR[(i * 2) % HAIR.length];
  const shirt = SHIRT[i % SHIRT.length];
  const back = long ? `<path d="M22 44c0-20 8-30 28-30s28 10 28 30v28H22z" fill="${hair}"/>` : '';
  const fringe = long
    ? 'M29 44c1-18 10-24 21-24s20 6 21 24c-8-3-12-8-15-14-6 8-16 12-27 14z'
    : 'M28 40c-1-17 9-25 22-25s23 8 22 25c-3-6-6-9-9-11-9 4-19 4-27 1-4 2-6 5-8 10z';
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">',
    `<rect width="100" height="100" fill="#dfe7e1"/>${back}`,
    `<path d="M12 104c2-22 16-30 38-30s36 8 38 30z" fill="${shirt}"/>`,
    `<path d="M42 60h16v14c0 5-16 5-16 0z" fill="${skin}"/>`,
    `<ellipse cx="50" cy="46" rx="20" ry="23" fill="${skin}"/>`,
    '<path d="M42 74c4 4 12 4 16 0v-5c-5 4-11 4-16 0z" fill="#000" opacity=".12"/>',
    `<path d="${fringe}" fill="${hair}"/>`,
    '<circle cx="42.5" cy="47" r="2.2" fill="#071b2a"/><circle cx="57.5" cy="47" r="2.2" fill="#071b2a"/>',
    '<path d="M43 57c4 4 10 4 14 0" fill="none" stroke="#071b2a" stroke-width="2" stroke-linecap="round"/>',
    '</svg>',
  ].join('');
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Name, plans attended, attendance (null for a newcomer), long hair. */
const CAST: [string, number, number | null, boolean][] = [
  ['Marta', 14, 100, true],
  ['Javi', 9, 90, false],
  ['Nerea', 22, 96, true],
  ['Luis', 31, 94, false],
  ['Carmen', 18, 100, true],
  ['Diego', 6, 86, false],
  ['Inés', 11, 92, true],
  ['Pablo', 3, 100, false],
  ['Lucía', 0, null, true],
  ['Andrés', 7, 88, false],
  ['Elena', 12, 100, true],
  ['Hugo', 2, 100, false],
  ['Sara', 5, 83, true],
  ['Toni', 16, 94, false],
  ['Irene', 0, null, true],
  ['Marcos', 8, 89, false],
];

/** A few have no photo, as a few people always will. */
export const extras = new Map<string, Extra>(
  CAST.map(([name, plans, attendancePct], i) => [
    name,
    { name, plans, attendancePct, dorsal: 1004 + i * 7, photo: i % 5 === 3 ? null : `foto/${name}` },
  ]),
);
export const portraits = CAST.map(([name, , , long], i) => [`foto/${name}`, portrait(i, long)] as const);

/** The seed's meeting points (supabase/seed-madrid.json), the ones used here. */
export const VENUES: VenueOption[] = (
  [
    ['alcala', 'Parque del Retiro — Puerta de Alcalá', 'parque', 'Retiro', 40.42, -3.6883],
    ['estanque', 'Parque del Retiro — Estanque Grande', 'parque', 'Retiro', 40.418, -3.683],
    ['debod', 'Templo de Debod', 'parque', 'Moncloa-Aravaca', 40.424, -3.7175],
    ['rio', 'Madrid Río — Puente de Toledo', 'parque', 'Arganzuela', 40.396, -3.713],
    ['matadero', 'Matadero Madrid', 'parque', 'Arganzuela', 40.392, -3.698],
    ['lago', 'Casa de Campo — Lago', 'parque', 'Moncloa-Aravaca', 40.418, -3.728],
    ['valle', 'CDM Vallehermoso', 'polideportivo', 'Chamberí', 40.442, -3.706],
    ['padel', 'Pistas de pádel — Chamberí', 'pista', 'Chamberí', 40.438, -3.703],
    ['campo', 'Campo de fútbol 7 — Centro', 'pista', 'Centro', 40.415, -3.705],
    ['roco', 'Rocódromo — Chamberí', 'rocodromo', 'Chamberí', 40.44, -3.698],
    ['malasana', 'Café en Malasaña', 'cafe', 'Centro', 40.426, -3.703],
    ['cafecham', 'Café en Chamberí', 'cafe', 'Chamberí', 40.436, -3.702],
    ['lavapies', 'Bar en Lavapiés', 'cafe', 'Centro', 40.409, -3.701],
  ] as const
).map(([id, name, kind, distrito, lat, lng]) => ({ id, name, kind, distrito, lat, lng, verified: true }));
