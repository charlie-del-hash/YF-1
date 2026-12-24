/**
 * Dorsal without a server.
 *
 * Stands in for every query and every action the screens call, over a handful
 * of invented people who live in this page. The screens, the words and the
 * rules about levels, hours and filters are the app's own.
 *
 * It is a stage, not a second implementation: it knows just enough of the
 * database's rules for the flows in words.ts to behave as they really do.
 * demo/src/contract.ts holds every function here to the app's own signature, so
 * `pnpm typecheck` fails when the app moves on and this does not.
 */
import { copy, joinErrorMessage } from '@/lib/copy/es-ES';
import type { Audience, GenderDecl, ReportReason, SportKey, ThirdHalf } from '@/lib/database.types';
import { formatLevelRange, getSport, levelInBand } from '@/lib/levels';
import {
  addDays, formatLongDate, formatTime, madridDateAndTime, madridInstant, madridWeekday, timeOfDay,
} from '@/lib/time';
import type { ChatState } from '@/features/chat/queries';
import type { MessageRow } from '@/features/chat/message';
import { DEFAULT_FILTERS, matchesFilters, whenRange, type DeckFilters } from '@/features/deck/filters';
import type { OnboardingInput } from '@/features/onboarding/schema';
import type { JoinResult, LeaveResult } from '@/features/plans/actions';
import type {
  DeckViewer, MyPlan, PlanCardData, PublicPlan, Regular, RosterEntry, VenueOption,
} from '@/features/plans/queries';
import type { PlanFormInput, VenuePinInput } from '@/features/plans/schema';
import type { ProfileEdit } from '@/features/profile/edit-schema';
import type { Palabra } from '@/features/reliability/palabra';
import type { PendingHostRoster, PendingSelfCheck } from '@/features/reliability/queries';
import type { MyReport, PendingCheck } from '@/features/safety/queries';
import { VENUES, extras, portraits } from './cast';
import { words } from './words';

export const ME = 'yo';
const HOUR = 3_600_000;
type Result = { ok: true } | { ok: false; error: string };
type Saved = { ok: true; id: string } | { ok: false; error: string };
const OK: Result = { ok: true };

// ── the state of this little world ──────────────────────────────────────────

interface Plan {
  id: string;
  sport: SportKey;
  startsAt: string;
  durationMin: number;
  venueId: string;
  thirdHalf: ThirdHalf;
  thirdHalfVenueId: string | null;
  levelMin: number;
  levelMax: number;
  capacity: number;
  /** ME, or the name of an extra. */
  host: string;
  cancelledReason: string | null;
  weekly: boolean;
  audience: Audience;
  minPlansRequired: number;
  note: string | null;
  going: string[];
  waiting: string[];
}

interface Message {
  id: string;
  planId: string;
  author: string;
  body: string;
  pinned: boolean;
  at: string;
}

interface Me {
  name: string;
  dorsal: number;
  distrito: string;
  travelKm: number;
  gender: GenderDecl | null;
  levels: Map<SportKey, number>;
  photo: string | null;
  plans: number;
}

const plans = new Map<string, Plan>();
const photos = new Map<string, string>(portraits);
const readAt = new Map<string, number>();
const swiped = new Set<string>();
const blocked = new Set<string>();
const answered = new Set<string>();
const checked = new Set<string>();
let venues: VenueOption[] = [];
let messages: Message[] = [];
let reports: MyReport[] = [];
let me: Me | null = null;
/** Whether there is a life already under way, or somebody who just signed up. */
let scripted = false;
let timers: number[] = [];
let serial = 0;

const uid = (prefix: string) => `${prefix}-${++serial}`;
const later = (ms: number, run: () => void) => void timers.push(window.setTimeout(run, ms));
const pause = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** Dates hang from today, so the demo opened next month is not a list of the past. */
const inDays = (days: number, time: string) =>
  madridInstant(madridDateAndTime(addDays(new Date(), days)).date, time).toISOString();
/** The coming Monday = 1 … Sunday = 7. Never today. */
const coming = (weekday: number, time: string) =>
  inDays((weekday - madridWeekday(new Date()) + 7) % 7 || 7, time);

type NewPlan = Pick<Plan, 'id' | 'sport' | 'startsAt' | 'venueId' | 'host' | 'capacity' | 'going'> &
  Partial<Plan>;
function put(plan: NewPlan) {
  plans.set(plan.id, {
    waiting: [], durationMin: 60, thirdHalf: 'cana', thirdHalfVenueId: null, levelMin: 2, levelMax: 7,
    cancelledReason: null, weekly: false, audience: 'todos', minPlansRequired: 0, note: null,
    ...plan,
  });
}

function write(planId: string, author: string, body: string, minutesAgo = 0, pinned = false) {
  const at = new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const message: Message = { id: uid('m'), planId, author, body, pinned, at };
  messages.push(message);
  return message;
}

/** Back to the door: nobody signed in, and the deck as it was. */
export function reset() {
  timers.forEach(window.clearTimeout);
  timers = [];
  for (const kept of [plans, readAt, swiped, blocked, answered, checked]) kept.clear();
  venues = [...VENUES];
  messages = [];
  reports = [];
  me = null;
  scripted = false;

  const deck: NewPlan[] = [
    { id: 'rio', sport: 'running', startsAt: inDays(1, '20:00'), venueId: 'rio', host: 'Marta', capacity: 6, going: ['Diego', 'Elena', 'Pablo'], levelMin: 4, thirdHalfVenueId: 'lavapies', note: 'Vamos hablando todo el rato. Si no puedes hablar, bajamos el ritmo.' },
    { id: 'padel', sport: 'padel', startsAt: inDays(2, '19:00'), venueId: 'padel', host: 'Javi', capacity: 3, going: ['Sara', 'Toni', 'Irene'], levelMax: 6, durationMin: 90, thirdHalfVenueId: 'cafecham' },
    { id: 'roco', sport: 'escalada', startsAt: inDays(3, '18:30'), venueId: 'roco', host: 'Nerea', capacity: 5, going: ['Hugo', 'Lucía'], levelMax: 5, durationMin: 120, note: 'Hay pies de gato para alquilar allí.' },
    { id: 'retiro', sport: 'running', startsAt: coming(6, '09:30'), venueId: 'alcala', host: 'Diego', capacity: 8, going: ['Marta', 'Inés', 'Andrés', 'Elena', 'Marcos'], levelMax: 5, thirdHalf: 'cafe', thirdHalfVenueId: 'malasana' },
    { id: 'futbol', sport: 'futbol', startsAt: coming(7, '11:00'), venueId: 'campo', host: 'Luis', capacity: 13, going: ['Toni', 'Marcos', 'Pablo', 'Hugo', 'Andrés', 'Javi', 'Elena', 'Sara', 'Diego'], levelMin: 3, levelMax: 6, thirdHalf: 'comida', note: 'Traigo petos. Salimos puntuales.' },
    { id: 'sierra', sport: 'senderismo', startsAt: coming(6, '09:00'), venueId: 'lago', host: 'Carmen', capacity: 10, going: ['Inés', 'Marcos', 'Lucía', 'Toni', 'Irene', 'Luis'], levelMin: 3, levelMax: 9, durationMin: 180, thirdHalf: 'comida' },
    { id: 'yoga', sport: 'yoga', startsAt: inDays(4, '09:30'), venueId: 'debod', host: 'Inés', capacity: 8, going: ['Carmen', 'Lucía', 'Sara', 'Irene', 'Nerea'], levelMin: 3, levelMax: 6, thirdHalf: 'desayuno' },
    // One of each of the rest, so whatever somebody signs up for has a card.
    { id: 'tenis', sport: 'tenis', startsAt: inDays(3, '20:00'), venueId: 'valle', host: 'Andrés', capacity: 3, going: ['Elena'], levelMin: 3, levelMax: 9, thirdHalf: 'ninguno' },
    { id: 'basket', sport: 'baloncesto', startsAt: coming(6, '12:00'), venueId: 'valle', host: 'Marcos', capacity: 9, going: ['Hugo', 'Luis', 'Pablo', 'Javi'], levelMin: 3, levelMax: 6 },
    { id: 'bici', sport: 'ciclismo', startsAt: coming(7, '09:00'), venueId: 'lago', host: 'Toni', capacity: 8, going: ['Carmen', 'Diego', 'Luis'], levelMin: 3, durationMin: 150, thirdHalf: 'desayuno' },
    { id: 'nado', sport: 'natacion', startsAt: inDays(2, '08:00'), venueId: 'valle', host: 'Elena', capacity: 5, going: ['Inés', 'Andrés'], levelMin: 3, levelMax: 9, thirdHalf: 'cafe' },
    { id: 'hyrox', sport: 'hyrox', startsAt: inDays(1, '19:00'), venueId: 'matadero', host: 'Sara', capacity: 7, going: ['Nerea', 'Marcos', 'Hugo'], levelMin: 3, levelMax: 9 },
    { id: 'fuerza', sport: 'fuerza', startsAt: inDays(2, '18:00'), venueId: 'valle', host: 'Hugo', capacity: 4, going: ['Toni'], levelMin: 3, levelMax: 9 },
  ];
  deck.forEach(put);
}
reset();

/** In with a name and a life already under way: plans, a chat, something past. */
export function enter(name: string) {
  reset();
  scripted = true;
  me = {
    name: name.trim().slice(0, 40) || words.door.nobody, dorsal: 1132, distrito: 'Arganzuela', travelKm: 5,
    gender: null, photo: null, plans: 3,
    levels: new Map([['running', 5], ['padel', 4], ['futbol', 3], ['escalada', 2], ['senderismo', 6], ['yoga', 3]]),
  };
  put({ id: 'jueves', sport: 'running', startsAt: inDays(2, '07:30'), venueId: 'estanque', host: 'Marta', capacity: 6, going: [ME, 'Pablo', 'Elena', 'Andrés'], levelMin: 4, thirdHalf: 'cafe', thirdHalfVenueId: 'malasana' });
  write('jueves', 'Marta', 'Quedamos en la barandilla del estanque, junto a las barcas.', 190, true);
  write('jueves', 'Pablo', 'Perfecto. Yo voy en metro, salgo por Retiro.', 150);
  write('jueves', 'Elena', '¿A alguien le sobra una linterna? A esa hora no se ve nada.', 12);
  readAt.set('jueves', Date.now() - HOUR);

  put({ id: 'fijo', sport: 'padel', startsAt: coming(2, '20:00'), venueId: 'padel', host: ME, capacity: 3, going: ['Javi', 'Sara'], levelMax: 6, durationMin: 90, weekly: true, thirdHalfVenueId: 'cafecham' });
  write('fijo', 'Javi', 'Yo llevo pelotas nuevas.', 300);
  readAt.set('fijo', Date.now());

  put({ id: 'ayer', sport: 'running', startsAt: inDays(-1, '19:30'), venueId: 'rio', host: 'Diego', capacity: 6, going: [ME, 'Marta', 'Inés'], levelMin: 4 });
  put({ id: 'domingo', sport: 'futbol', startsAt: inDays(-6, '11:00'), venueId: 'campo', host: 'Luis', capacity: 13, going: [ME, 'Toni', 'Marcos', 'Pablo', 'Hugo'], levelMin: 3, levelMax: 6, thirdHalf: 'comida' });
  answered.add('domingo');
  checked.add('domingo');
}

export const entered = () => me !== null;
export const isScripted = () => scripted;
export const myName = () => me?.name ?? '';

// ── talking to the screen ───────────────────────────────────────────────────

export interface Notice {
  title: string;
  body: string;
  url?: string;
}
/** The shell fills these in. */
export const shell = {
  changed: () => {},
  notify: (() => {}) as (notice: Notice) => void,
  path: () => '/',
};

/** What revalidatePath() does for the app: the reply comes with a new page. */
async function reply<T>(value: T): Promise<T> {
  await pause(260);
  shell.changed();
  return value;
}

export type RealtimeEvent = 'INSERT' | 'UPDATE' | 'DELETE';
type Listener = (event: RealtimeEvent, row: MessageRow & { plan_id: string }) => void;
export const listeners = new Set<Listener>();

const somebody = (id: string) =>
  id === ME
    ? { id, name: me!.name, dorsal: me!.dorsal, photo: me!.photo }
    : { id, ...extras.get(id)! };

const toRow = (m: Message): MessageRow & { plan_id: string } => ({
  id: m.id, plan_id: m.planId, user_id: m.author, body: m.body, is_pinned: m.pinned, created_at: m.at,
  author: { display_name: somebody(m.author).name, dorsal_number: somebody(m.author).dorsal },
});
export const messageRows = () => messages.filter((m) => !blocked.has(m.author)).map(toRow);
const announce = (event: RealtimeEvent, message: Message) =>
  listeners.forEach((listen) => listen(event, toRow(message)));

/** Somebody writes. With the thread closed it arrives as a notification. */
function arrives(planId: string, author: string, body: string) {
  const plan = plans.get(planId);
  if (!plan || plan.cancelledReason || blocked.has(author) || !isIn(plan)) return;
  announce('INSERT', write(planId, author, body));
  const url = `/planes/${planId}/chat`;
  if (shell.path() !== url) {
    shell.notify({ title: copy.push.message.title(author), body: copy.push.message.body(body), url });
  }
}

const isIn = (plan: Plan) => plan.host === ME || plan.going.includes(ME);
const isPast = (plan: Plan) => Date.parse(plan.startsAt) + plan.durationMin * 60_000 < Date.now();
const venueOf = (id: string | null) => venues.find((v) => v.id === id) ?? null;

function toCard(plan: Plan): PlanCardData {
  const venue = venueOf(plan.venueId)!;
  const host = somebody(plan.host);
  return {
    id: plan.id, sport: plan.sport, startsAt: plan.startsAt, durationMin: plan.durationMin,
    distrito: venue.distrito, levelMin: plan.levelMin, levelMax: plan.levelMax,
    levelDisplay: formatLevelRange(plan.sport, plan.levelMin, plan.levelMax),
    capacity: plan.capacity, joinedCount: plan.going.length, thirdHalf: plan.thirdHalf,
    thirdHalfVenueName: venueOf(plan.thirdHalfVenueId)?.name ?? null, audience: plan.audience,
    minPlansRequired: plan.minPlansRequired, meetingNote: plan.note, isSeed: false,
    status: plan.cancelledReason ? 'cancelled' : plan.going.length >= plan.capacity ? 'full' : 'open',
    cancelledReason: plan.cancelledReason, recurringRule: plan.weekly ? 'weekly' : null,
    venueId: plan.venueId, thirdHalfVenueId: plan.thirdHalfVenueId, venue,
    host: { id: host.id, displayName: host.name, dorsalNumber: host.dorsal, photoUrl: host.photo },
  };
}

// ── features/plans/queries ──────────────────────────────────────────────────

export async function getViewer(): Promise<DeckViewer | null> {
  return me && { id: ME, distrito: me.distrito, gender: me.gender, levels: me.levels };
}

export async function getDeck(
  viewer: DeckViewer,
  filters: DeckFilters = DEFAULT_FILTERS,
): Promise<PlanCardData[]> {
  const { from, to } = whenRange(filters.when);
  const near = (p: PlanCardData) => Number(p.distrito === viewer.distrito);
  return [...plans.values()]
    .filter((p) => !isIn(p) && !p.waiting.includes(ME) && !swiped.has(p.id) && !blocked.has(p.host))
    .map(toCard)
    .filter((p) => p.status !== 'cancelled')
    .filter((p) => (filters.sport ? p.sport === filters.sport : viewer.levels.has(p.sport)))
    .filter((p) => new Date(p.startsAt) >= from && (!to || new Date(p.startsAt) < to))
    .filter((p) => !filters.withThirdHalf || p.thirdHalf !== 'ninguno')
    .filter((p) => !filters.womenOnly || p.audience === 'solo_mujeres')
    .filter((p) => matchesFilters(p, filters, viewer.levels, timeOfDay))
    .map((p) => ({ ...p, outOfBand: !levelInBand(viewer.levels.get(p.sport), p.levelMin, p.levelMax) }))
    .sort((a, b) => near(b) - near(a) || a.startsAt.localeCompare(b.startsAt));
}

export async function getPlan(id: string): Promise<PlanCardData | null> {
  const plan = plans.get(id);
  return plan && !blocked.has(plan.host) ? toCard(plan) : null;
}

export async function getRoster(planId: string): Promise<RosterEntry[]> {
  return (plans.get(planId)?.going ?? [])
    .filter((id) => !blocked.has(id))
    .map(somebody)
    .map((p) => ({ userId: p.id, displayName: p.name, dorsalNumber: p.dorsal, photoUrl: p.photo, status: 'joined' }));
}

export async function getMyStatus(planId: string): Promise<string | null> {
  const plan = plans.get(planId);
  return plan?.going.includes(ME) ? 'joined' : plan?.waiting.includes(ME) ? 'waitlist' : null;
}

export async function getVenues(distrito?: string): Promise<VenueOption[]> {
  const near = (v: VenueOption) => Number(v.distrito === distrito);
  return [...venues].sort((a, b) => near(b) - near(a) || a.distrito.localeCompare(b.distrito));
}

export async function getMyPlans(): Promise<{ upcoming: MyPlan[]; past: MyPlan[] }> {
  const mine = [...plans.values()]
    .filter((p) => (isIn(p) || p.waiting.includes(ME)) && !blocked.has(p.host))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const show = (p: Plan): MyPlan => ({
    ...toCard(p),
    myStatus: p.host === ME ? 'host' : p.waiting.includes(ME) ? 'waitlist' : 'joined',
  });
  return {
    upcoming: mine.filter((p) => !isPast(p)).map(show),
    past: mine.filter(isPast).map(show).reverse(),
  };
}

export async function getLeaveCost(planId: string): Promise<'early_cancel' | 'late_cancel'> {
  const hours = (Date.parse(plans.get(planId)!.startsAt) - Date.now()) / HOUR;
  return hours >= 12 ? 'early_cancel' : 'late_cancel';
}

export async function getPlansNeedingPeople(): Promise<PlanCardData[]> {
  return [];
}

export async function getMyRegulars(): Promise<Regular[]> {
  if (!scripted) return [];
  return (['Javi', 'Sara'] as const)
    .filter((name) => !blocked.has(name))
    .map((name, i) => ({ userId: name, displayName: name, dorsalNumber: extras.get(name)!.dorsal, attended: 4 - i * 2 }));
}

export async function rollForwardMyRecurring(): Promise<number> {
  return 0;
}

export async function getPublicPlan(id: string): Promise<PublicPlan | null> {
  const plan = plans.get(id);
  if (!plan || plan.cancelledReason || Date.parse(plan.startsAt) < Date.now()) return null;
  if (plan.audience !== 'todos') return null;
  const card = toCard(plan);
  return { ...card, venueName: card.venue?.name ?? null, hostName: card.host?.displayName ?? null };
}

// ── features/plans/actions ──────────────────────────────────────────────────

export async function joinPlan(planId: string, minPlansRequired = 0): Promise<JoinResult> {
  const plan = plans.get(planId);
  const no = (code: string): JoinResult => ({ ok: false, error: joinErrorMessage(code, minPlansRequired) });
  if (!plan || plan.cancelledReason) return no('plan_closed');
  if (Date.parse(plan.startsAt) <= Date.now()) return no('plan_started');
  if (!levelInBand(me!.levels.get(plan.sport), plan.levelMin, plan.levelMax)) return no('level_mismatch');

  swiped.add(planId);
  if (plan.going.length < plan.capacity) {
    plan.going.push(ME);
    greet(plan, 4_500);
    return reply({ ok: true, status: 'joined' });
  }

  plan.waiting.push(ME);
  // What a waitlist does, without the wait.
  later(7_000, () => {
    if (!plan.waiting.includes(ME)) return;
    plan.waiting = [];
    plan.going = [...plan.going.slice(0, -1), ME];
    shell.notify({
      title: copy.push.promoted.title,
      body: copy.push.promoted.body(getSport(plan.sport).label),
      url: `/planes/${planId}`,
    });
    greet(plan, 6_000);
  });
  return reply({ ok: true, status: 'waitlist' });
}

function greet(plan: Plan, ms: number) {
  later(ms, () =>
    arrives(plan.id, plan.host, words.greeting(me!.name, venueOf(plan.venueId)!.name)),
  );
}

export async function passPlan(planId: string): Promise<{ ok: boolean }> {
  swiped.add(planId);
  return OK;
}

export async function leavePlan(planId: string): Promise<LeaveResult> {
  const plan = plans.get(planId)!;
  const cost = plan.waiting.includes(ME) ? 'waitlist_left' : await getLeaveCost(planId);
  plan.going = plan.going.filter((id) => id !== ME);
  plan.waiting = plan.waiting.filter((id) => id !== ME);
  return reply({ ok: true, cost });
}

export async function cancelPlan(
  planId: string,
  reason: string,
  scope: 'week' | 'all' = 'all',
): Promise<Result> {
  const plan = plans.get(planId)!;
  if (plan.weekly && scope === 'week') {
    const { date } = madridDateAndTime(addDays(new Date(plan.startsAt), 7));
    const { time } = madridDateAndTime(plan.startsAt);
    put({ ...plan, id: uid('fijo'), startsAt: madridInstant(date, time).toISOString(), going: [], waiting: [] });
  }
  plan.cancelledReason = reason.trim();
  plan.weekly = false;
  return reply(OK);
}

const JOINERS = ['Lucía', 'Marcos', 'Nerea', 'Hugo'];

export async function savePlan(input: PlanFormInput, planId?: string): Promise<Saved> {
  const at = madridInstant(input.date, input.time);
  const startsAt = at.toISOString();
  const venue = venueOf(input.venueId);
  const before = planId ? plans.get(planId) : undefined;
  if (at.getTime() <= Date.now()) return { ok: false, error: copy.create.errors.past };
  if (!venue) return { ok: false, error: copy.create.errors.venue };
  if (before && input.capacity < before.going.length) {
    return { ok: false, error: copy.create.errors.capacityBelowJoined };
  }

  const id = planId ?? uid('mio');
  put({
    ...input, id, startsAt, host: ME, weekly: input.repeatWeekly, note: input.meetingNote,
    going: before?.going ?? [], waiting: before?.waiting ?? [],
  });

  if (before) {
    if (before.going.length > 0 && (before.startsAt !== startsAt || before.venueId !== venue.id)) {
      const said = copy.chat.planChanged(formatLongDate(at), formatTime(at), venue.name);
      announce('INSERT', write(id, ME, said));
    }
    return reply({ ok: true, id });
  }

  const arriving = JOINERS.filter((name) => !blocked.has(name)).slice(0, input.capacity);
  arriving.forEach((name, i) =>
    later(5_000 + i * 6_000, () => {
      const plan = plans.get(id);
      if (plan && !plan.cancelledReason && plan.going.length < plan.capacity) plan.going.push(name);
    }),
  );
  // The first and the third say so, moments after signing up.
  words.joiners.forEach((line, i) => {
    const name = arriving[i * 2];
    if (name) later(5_600 + i * 12_900, () => arrives(id, name, line));
  });
  return reply({ ok: true, id });
}

export async function createVenue(input: VenuePinInput): Promise<Saved> {
  const name = input.name.trim();
  if (name.length < 3) return { ok: false, error: copy.create.errors.venueName };
  const id = uid('sitio');
  venues.push({ ...input, id, name, kind: 'otro', verified: false });
  return { ok: true, id };
}

// ── features/chat ───────────────────────────────────────────────────────────

export async function getChat(planId: string): Promise<ChatState> {
  const plan = plans.get(planId);
  const closes = plan ? Date.parse(plan.startsAt) + plan.durationMin * 60_000 + 48 * HOUR : 0;
  return {
    planId, canUse: Boolean(plan && isIn(plan)), isOpen: closes > Date.now(), isHost: plan?.host === ME,
    closesAt: plan ? new Date(closes).toISOString() : null,
    messages: messages
      .filter((m) => m.planId === planId && !blocked.has(m.author))
      .map((m) => ({
        id: m.id, userId: m.author, body: m.body, isPinned: m.pinned, createdAt: m.at,
        authorName: somebody(m.author).name, authorDorsal: somebody(m.author).dorsal,
      })),
  };
}

export async function getUnreadCounts(): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const m of messages) {
    if (m.author === ME || blocked.has(m.author)) continue;
    if (Date.parse(m.at) > (readAt.get(m.planId) ?? 0)) counts.set(m.planId, (counts.get(m.planId) ?? 0) + 1);
  }
  return counts;
}

let turn = 0;
export async function sendMessage(planId: string, body: string): Promise<Saved> {
  await pause(180);
  const message = write(planId, ME, body.trim());
  announce('INSERT', message);

  const plan = plans.get(planId)!;
  const company = [plan.host, ...plan.going].filter((id) => id !== ME && !blocked.has(id));
  if (company.length > 0) {
    const lines = body.includes('?') ? words.answersToQuestions : words.answers;
    const author = company[turn % company.length]!;
    const line = lines[turn % lines.length]!;
    turn++;
    later(1_600 + (turn % 3) * 700, () => arrives(planId, author, line));
  }
  return { ok: true, id: message.id };
}

export async function deleteMessage(_planId: string, messageId: string): Promise<Result> {
  const message = messages.find((m) => m.id === messageId);
  messages = messages.filter((m) => m.id !== messageId);
  if (message) announce('DELETE', message);
  return OK;
}

export async function pinMessage(planId: string, messageId: string): Promise<Result> {
  for (const m of messages) if (m.planId === planId) m.pinned = m.id === messageId;
  return OK;
}

export async function unpinMessage(planId: string): Promise<Result> {
  return pinMessage(planId, '');
}

export async function markChatRead(planId: string): Promise<{ ok: boolean }> {
  readAt.set(planId, Date.now());
  return OK;
}

// ── features/reliability ────────────────────────────────────────────────────

export async function getPalabra(userId: string): Promise<Palabra> {
  if (userId === ME) {
    const attended = me?.plans ?? 0;
    return { plans: attended, attendancePct: attended ? 100 : null, isNewcomer: attended === 0 };
  }
  const { plans: attended, attendancePct } = extras.get(userId)!;
  return { plans: attended, attendancePct, isNewcomer: attendancePct === null };
}

export async function getPalabraMany(userIds: string[]): Promise<Map<string, Palabra>> {
  return new Map(await Promise.all(userIds.map(async (id) => [id, await getPalabra(id)] as const)));
}

const happened = () => [...plans.values()].filter((p) => isPast(p) && p.going.includes(ME));
const asPending = (p: Plan) => ({ planId: p.id, sport: p.sport, startsAt: p.startsAt });

export async function getPendingAttendance(): Promise<{
  self: PendingSelfCheck[];
  hosting: PendingHostRoster[];
}> {
  return { self: happened().filter((p) => !answered.has(p.id)).map(asPending), hosting: [] };
}

export async function confirmAttendance(planId: string, came: boolean): Promise<Result> {
  answered.add(planId);
  if (came) me!.plans += 1;
  return reply(OK);
}

export async function markAttendance(): Promise<Result> {
  return OK;
}

// ── features/safety ─────────────────────────────────────────────────────────

/** Asked after "¿fuiste?", so the first visit is one question and not two. */
export async function getPendingSafetyChecks(): Promise<PendingCheck[]> {
  return happened().filter((p) => answered.has(p.id) && !checked.has(p.id)).map(asPending);
}

export async function recordSafetyCheck(planId: string): Promise<Result> {
  checked.add(planId);
  return reply(OK);
}

export async function getMyReports(): Promise<MyReport[]> {
  return reports;
}

export async function isAdmin(): Promise<boolean> {
  return false;
}

export async function submitReport({ reason }: { reason: ReportReason }): Promise<Result> {
  const createdAt = new Date().toISOString();
  reports = [{ id: uid('r'), reason, status: 'open', resolution: null, createdAt }, ...reports];
  return OK;
}

export async function blockUser(
  userId: string,
): Promise<{ ok: true; sharedPlanIds: string[] } | { ok: false; error: string }> {
  const shared = [...plans.values()].filter(
    (p) => !isPast(p) && !p.cancelledReason && p.going.includes(ME) && (p.host === userId || p.going.includes(userId)),
  );
  blocked.add(userId);
  return { ok: true, sharedPlanIds: shared.map((p) => p.id) };
}

export async function leaveForSafety(planIds: string[]): Promise<Result> {
  for (const id of planIds) {
    const plan = plans.get(id)!;
    plan.going = plan.going.filter((u) => u !== ME);
  }
  return reply(OK);
}

// ── features/profile and features/onboarding ────────────────────────────────

const levelsOf = (sports: ProfileEdit['sports']) => new Map(sports.map((s) => [s.sport, s.levelNorm]));

export async function setMyPhoto(path: string | null): Promise<Result> {
  me!.photo = path;
  return reply(OK);
}

export async function updateMyProfile(input: ProfileEdit): Promise<Result> {
  const { displayName, distrito, travelKm, gender, sports } = input;
  me = { ...me!, name: displayName, distrito, travelKm, gender, levels: levelsOf(sports) };
  return reply(OK);
}

export async function completeOnboarding(input: OnboardingInput): Promise<Result> {
  const { displayName, distrito, travelKm, gender, photoUrl, sports } = input;
  me = {
    name: displayName, distrito, travelKm, gender, photo: photoUrl, plans: 0, dorsal: 1132,
    levels: levelsOf(sports),
  };
  return reply(OK);
}

/** Somebody's own photo stays in the page it was chosen in. */
export const keepPhoto = (path: string, file: File) => void photos.set(path, URL.createObjectURL(file));

export async function signPhoto(path: string | null | undefined): Promise<string | null> {
  return (path && photos.get(path)) || null;
}

export async function signPhotos(paths: (string | null | undefined)[]): Promise<Map<string, string>> {
  return new Map([...photos].filter(([path]) => paths.includes(path)));
}

// ── the rows the pages read for themselves ──────────────────────────────────

export function profileRows() {
  if (!me) return [];
  return [{
    id: ME, display_name: me.name, dorsal_number: me.dorsal, distrito: me.distrito, travel_km: me.travelKm,
    bio: null, photo_url: me.photo, gender: me.gender,
  }];
}
export const sportRows = () =>
  [...(me?.levels ?? [])].map(([sport, level_norm]) => ({ user_id: ME, sport, level_norm }));
