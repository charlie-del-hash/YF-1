/**
 * A plan as a calendar event (RFC 5545).
 *
 * The cheapest thing in the product that makes somebody turn up: the plan sits
 * next to the rest of their week, and their own phone reminds them. No calendar
 * provider is involved — it is a file, and what opens it is their business.
 */
export interface CalendarPlan {
  id: string;
  title: string;
  startsAt: string;
  durationMin: number;
  place: string;
  /** The public meeting point, and only that. Null for a plan with no venue. */
  at: { lat: number; lng: number } | null;
  url: string;
}

/** `20261226T100000Z` — always UTC, so no VTIMEZONE and no guessing. */
const stamp = (at: Date) => at.toISOString().replace(/[-:]|\.\d{3}/g, '');

/** Commas, semicolons and backslashes are syntax in a value. */
const text = (value: string) =>
  value.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');

/** Lines are 75 octets at most — octets, and Spanish has two-octet letters. */
function fold(line: string): string {
  const out: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = new TextEncoder().encode(char).length;
    if (size + bytes > (out.length === 0 ? 75 : 74)) {
      out.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += bytes;
  }
  return [...out, current].join('\r\n ');
}

export function toCalendar(plan: CalendarPlan, now: Date = new Date()): string {
  const start = new Date(plan.startsAt);
  const end = new Date(start.getTime() + plan.durationMin * 60_000);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Dorsal//ES',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    // The same plan is the same event: adding it again after the host moves it
    // updates the one in the calendar rather than leaving two.
    `UID:${plan.id}@dorsal`,
    `SEQUENCE:${Math.floor(now.getTime() / 1000)}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${text(plan.title)}`,
    `LOCATION:${text(plan.place)}`,
    ...(plan.at ? [`GEO:${plan.at.lat};${plan.at.lng}`] : []),
    `DESCRIPTION:${text(plan.url)}`,
    `URL:${plan.url}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:-PT2H',
    `DESCRIPTION:${text(plan.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n');
}
