import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { copy } from '@/lib/copy/es-ES';
import { getSport } from '@/lib/levels';
import { formatDayTag, formatTime } from '@/lib/time';
import { getPublicPlan } from '@/features/plans/queries';

/**
 * What a shared plan looks like in a WhatsApp group before anybody taps it.
 *
 * The same card as in the app — day, hour, sport, place, plazas — because that
 * is the whole pitch. It says what the page itself says to a stranger and
 * nothing more: same function, same refusals, no names of who is going.
 */
export const alt = copy.app.tagline;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// The renderer has no CSS variables, so these are app/globals.css by hand.
const CAL = '#f1f4ef';
const LINEA = '#ffffff';
const PISTA = '#0e5c8c';
const CESPED = '#17794a';
const TINTA = '#071b2a';
const TINTA_60 = '#40566b';
const BORDE = '#c9d2cb';

const font = (file: string) => readFile(join(process.cwd(), 'assets/fonts', file));

export default async function PlanImage({
  params,
}: {
  // A plain object here in Next 15, unlike in a page, and a promise from 16.
  params: { id: string } | Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [plan, display, body] = await Promise.all([
    getPublicPlan(id),
    font('BarlowCondensed-ExtraBold.woff'),
    font('Archivo-Medium.woff'),
  ]);
  const remaining = plan ? Math.max(0, plan.capacity - plan.joinedCount) : 0;
  const big = { fontFamily: 'Barlow', fontWeight: 800 } as const;

  // The renderer lays a fragment out as a row, so every group is its own div.
  const column = { display: 'flex', flexDirection: 'column' } as const;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%', height: '100%', display: 'flex',
          background: CAL, color: TINTA, padding: 56, fontFamily: 'Archivo',
        }}
      >
        <div
          style={{
            display: 'flex', flex: 1, overflow: 'hidden',
            background: LINEA, border: `2px solid ${BORDE}`, borderRadius: 8,
          }}
        >
          {/* The lane marking. A strip rather than a border: borders of two
              widths meet at a slant here. */}
          <div style={{ display: 'flex', width: 16, background: PISTA }} />
          {plan ? (
            <div style={{ ...column, flex: 1, justifyContent: 'space-between', padding: '40px 48px' }}>
              <div style={column}>
                <div style={{ ...big, display: 'flex', fontSize: 128, lineHeight: 1 }}>
                  {`${formatDayTag(plan.startsAt)} · ${formatTime(plan.startsAt)}`}
                </div>
                <div style={{ ...big, display: 'flex', fontSize: 76, lineHeight: 1.15, color: PISTA }}>
                  {getSport(plan.sport).label}
                </div>
                <div style={{ display: 'flex', fontSize: 40, marginTop: 14 }}>
                  {plan.venueName ?? plan.distrito}
                </div>
                <div style={{ display: 'flex', fontSize: 34, marginTop: 6, color: TINTA_60 }}>
                  {plan.levelDisplay}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                <div style={{ display: 'flex', fontSize: 38, color: remaining === 0 ? TINTA_60 : CESPED }}>
                  {remaining === 0 ? copy.publicPlan.full : copy.publicPlan.remaining(remaining)}
                </div>
                <div style={{ ...big, display: 'flex', fontSize: 56, lineHeight: 1, color: PISTA }}>
                  {copy.app.name}
                </div>
              </div>
            </div>
          ) : (
            <div style={{ ...column, flex: 1, justifyContent: 'center', padding: '40px 48px' }}>
              <div style={{ ...big, display: 'flex', fontSize: 180, lineHeight: 1, color: PISTA }}>
                {copy.app.name}
              </div>
              <div style={{ display: 'flex', fontSize: 44, marginTop: 12, color: TINTA_60 }}>
                {copy.app.tagline}
              </div>
            </div>
          )}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Barlow', data: display, weight: 800 },
        { name: 'Archivo', data: body, weight: 500 },
      ],
    },
  );
}
