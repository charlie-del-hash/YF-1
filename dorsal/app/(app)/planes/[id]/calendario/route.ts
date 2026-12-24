import type { NextRequest } from 'next/server';
import { getSport } from '@/lib/levels';
import { copy } from '@/lib/copy/es-ES';
import { toCalendar } from '@/features/plans/calendar';
import { getPlan } from '@/features/plans/queries';

/**
 * The plan as a file for the phone's calendar. The middleware asks for a
 * session and RLS decides whether this plan exists for whoever is asking, so a
 * plan that is not theirs to see is a 404 here exactly as it is on the screen.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const plan = await getPlan((await params).id);
  if (!plan || plan.status === 'cancelled') return new Response(null, { status: 404 });

  const body = toCalendar({
    id: plan.id,
    title: `${getSport(plan.sport).label} · ${copy.app.name}`,
    startsAt: plan.startsAt,
    durationMin: plan.durationMin,
    place: plan.venue?.name ?? plan.distrito,
    at: plan.venue ? { lat: plan.venue.lat, lng: plan.venue.lng } : null,
    url: `${request.nextUrl.origin}/planes/${plan.id}`,
  });

  return new Response(body, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      // Inline, because that is what makes an iPhone offer to add it rather
      // than drop a file in a folder.
      'Content-Disposition': 'inline; filename="dorsal.ics"',
      'Cache-Control': 'private, no-store',
    },
  });
}
