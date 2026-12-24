import { describe, expect, it } from 'vitest';
import { toCalendar, type CalendarPlan } from './calendar';

const plan: CalendarPlan = {
  id: 'abc',
  title: 'Fútbol 7 / 11',
  startsAt: '2026-10-25T01:30:00+02:00',
  durationMin: 90,
  place: 'Polideportivo, pista 3; puerta norte',
  at: { lat: 40.42, lng: -3.68 },
  url: 'https://dorsal.test/planes/abc',
};
const lines = (p: CalendarPlan) => toCalendar(p, new Date('2026-10-01T10:00:00Z')).split('\r\n');

describe('toCalendar', () => {
  it('writes instants, so the night the clocks change is not ambiguous', () => {
    expect(lines(plan)).toContain('DTSTART:20261024T233000Z');
    expect(lines(plan)).toContain('DTEND:20261025T010000Z');
  });

  it('escapes what the format would read as syntax', () => {
    expect(lines(plan)).toContain('LOCATION:Polideportivo\\, pista 3\\; puerta norte');
    // A venue is typed by a host. It cannot add a line to somebody's calendar.
    const nasty = lines({ ...plan, place: 'Parque\r\nATTENDEE:mailto:x@y.z' });
    expect(nasty.some((l) => l.startsWith('ATTENDEE'))).toBe(false);
  });

  it('folds at 75 octets, not 75 letters, and loses nothing', () => {
    const place = 'ñ'.repeat(120);
    const out = toCalendar({ ...plan, place });
    for (const line of out.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(out.replace(/\r\n /g, '')).toContain(`LOCATION:${place}`);
  });

  it('keeps one identity across changes, and leaves out a place it does not have', () => {
    expect(lines(plan)).toContain('UID:abc@dorsal');
    expect(lines({ ...plan, at: null }).some((l) => l.startsWith('GEO'))).toBe(false);
  });
});
