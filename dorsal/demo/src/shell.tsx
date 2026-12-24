/**
 * The phone, the list beside it, and a router that renders the app's own pages.
 *
 * Those pages are async server components. Nothing stops a browser calling one
 * and rendering what it returns, as long as whatever it awaits is there — which
 * is what backend.ts and supabase.ts are for.
 */
import { Fragment, useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import AppLayout from '@/app/(app)/layout';
import AccountPage from '@/app/(app)/mi-cuenta/page';
import EditProfilePage from '@/app/(app)/mi-dorsal/editar/page';
import ProfilePage from '@/app/(app)/mi-dorsal/page';
import MyPlansPage from '@/app/(app)/mis-planes/page';
import ChatPage from '@/app/(app)/planes/[id]/chat/page';
import EditPlanPage from '@/app/(app)/planes/[id]/editar/page';
import PlanPage from '@/app/(app)/planes/[id]/page';
import NewPlanPage from '@/app/(app)/planes/nuevo/page';
import DeckPage from '@/app/(app)/planes/page';
import OnboardingPage from '@/app/alta/page';
import Missing from '@/app/not-found';
import PublicPlanPage from '@/app/p/[id]/page';
import { Button } from '@/components/ui/button';
import { inputClass } from '@/components/ui/field';
import { copy } from '@/lib/copy/es-ES';
import * as backend from './backend';
import { NotFound, Redirect, bare, nav } from './next';
import { words } from './words';

// ── which screen ────────────────────────────────────────────────────────────

type Query = Record<string, string>;
type Screen = (id: string, query: Query) => Promise<ReactNode>;
const later = <T,>(value: T) => Promise.resolve(value);
const inside = (screen: Screen): Screen => async (id, query) =>
  AppLayout({ children: await screen(id, query) });

const SCREENS: [RegExp, Screen][] = [
  [/^\/planes$/, inside((_, query) => DeckPage({ searchParams: later(query) }))],
  [/^\/planes\/nuevo$/, inside((_, query) => NewPlanPage({ searchParams: later(query) }))],
  [/^\/planes\/([^/]+)$/, inside((id) => PlanPage({ params: later({ id }) }))],
  [/^\/planes\/([^/]+)\/editar$/, inside((id) => EditPlanPage({ params: later({ id }) }))],
  [/^\/planes\/([^/]+)\/chat$/, inside((id) => ChatPage({ params: later({ id }) }))],
  [/^\/mis-planes$/, inside(() => MyPlansPage())],
  [/^\/mi-dorsal$/, inside(() => ProfilePage())],
  [/^\/mi-dorsal\/editar$/, inside(() => EditProfilePage())],
  [/^\/mi-cuenta$/, inside(() => AccountPage())],
  [/^\/alta$/, (_, query) => OnboardingPage({ searchParams: later(query) })],
  [/^\/p\/([^/]+)$/, (id) => PublicPlanPage({ params: later({ id }) })],
];

async function find(full: string): Promise<ReactNode> {
  const path = bare(full);
  const query: Query = Object.fromEntries(new URLSearchParams(full.split('?')[1] ?? ''));

  if (path === '/entrar' && backend.entered()) throw new Redirect(query.volver ?? '/planes');
  if (path === '/entrar') return <Door next={query.volver ?? '/planes'} />;
  const open = path.startsWith('/alta') || path.startsWith('/p/');
  if (path === '/' || (!backend.entered() && !open)) return <Door next="/planes" />;

  for (const [route, screen] of SCREENS) {
    const hit = route.exec(path);
    if (hit) return screen(hit[1] ?? '', query);
  }
  throw new NotFound();
}

/** These belong to the life already under way, so somebody new has none. */
const SCRIPTED = new Set<string>(['/planes/jueves/chat', '/planes/fijo']);

/** From the list: be whoever that flow needs, then go. */
function jump(to: string) {
  const stranger = to === '/alta' || to.startsWith('/p/');
  if (to === '/alta') backend.reset();
  else if (!stranger && (!backend.entered() || (SCRIPTED.has(to) && !backend.isScripted()))) {
    backend.enter(backend.myName());
  }
  nav.go(to);
}

/** The app lets you in with a link by mail. Here a name is enough. */
function Door({ next }: { next: string }) {
  const [name, setName] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    backend.enter(name);
    nav.go(next);
  }

  return (
    <main className="door flex min-h-dvh flex-col">
      <svg viewBox="0 0 390 330" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
        <rect width="390" height="330" fill="#0e5c8c" />
        <path d="M0 214 390 150v180H0z" fill="#0a4569" />
        <g fill="none" stroke="#fff" strokeWidth="7">
          <path d="M-20 218 410 147M96 199l64 140M300 165l120 150" />
          <ellipse cx="196" cy="184" rx="78" ry="30" transform="rotate(-9 196 184)" />
        </g>
        <g transform="rotate(-7 200 110)">
          <path d="M106 58h206v128H106z" fill="#071b2a" opacity=".35" />
          <path d="M97 47h206v128H97z" fill="#e4ff3f" />
          <g fill="#0e5c8c">
            <circle cx="109" cy="59" r="4.5" />
            <circle cx="291" cy="59" r="4.5" />
            <circle cx="109" cy="163" r="4.5" />
            <circle cx="291" cy="163" r="4.5" />
          </g>
          <text x="200" y="146" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="800" fontSize="104" fill="#071b2a">
            1132
          </text>
        </g>
      </svg>
      <form className="flex flex-1 flex-col gap-4 px-5 pb-6 pt-5" onSubmit={submit}>
        <div>
          <h1 className="font-display text-6xl font-extrabold leading-none text-pista">
            {copy.app.name}
          </h1>
          <p className="mt-1 text-[17px]">
            {copy.app.tagline}. {words.door.pitch}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="name" className="font-medium">
            {copy.onboarding.identity.nameLabel}
          </label>
          <input
            id="name"
            className={inputClass}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={copy.onboarding.identity.namePlaceholder}
            maxLength={40}
            autoComplete="given-name"
          />
        </div>
        <Button type="submit">{words.door.enter}</Button>
        <p className="mt-auto text-[15px] text-tinta-60">{words.door.note}</p>
      </form>
    </main>
  );
}

// ── the page ────────────────────────────────────────────────────────────────

function ToTry({ onPick }: { onPick: (to: string) => void }) {
  return (
    <ol className="to-try">
      {words.toTry.map(({ title, body, to }) => (
        <li key={to}>
          <button type="button" onClick={() => onPick(to)}>
            <b>{title}</b>
            <span>{body}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Demo() {
  const [view, setView] = useState<{ screen: ReactNode; visit: number }>();
  const [notice, setNotice] = useState<backend.Notice | null>(null);
  const [menu, setMenu] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let latest = 0;
    let visit = 0;
    let shown = '';

    async function show() {
      const mine = ++latest;
      const path = nav.path;
      let screen: ReactNode;
      try {
        screen = await find(path);
      } catch (cause) {
        if (cause instanceof Redirect) return nav.go(cause.to);
        if (!(cause instanceof NotFound)) throw cause;
        screen = <Missing />;
      }
      if (mine !== latest) return;

      // A new place starts afresh and at the top. The same one, revalidated,
      // keeps what is half-typed in it.
      const moved = shown !== path;
      if (moved) visit++;
      shown = path;
      setView({ screen, visit });
      if (moved) scroller.current?.scrollTo(0, 0);
    }

    backend.shell.changed = show;
    backend.shell.path = () => bare(nav.path);
    backend.shell.notify = setNotice;
    void show();
    return nav.watch(show);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 6_000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  /** Every link in the app comes through here, next/link and plain ones alike. */
  function follow(event: MouseEvent) {
    const to = (event.target as Element).closest('a')?.getAttribute('href');
    if (!to?.startsWith('/')) return;
    event.preventDefault();
    if (to.endsWith('/calendario')) {
      return setNotice({ title: copy.plan.addToCalendar, body: words.calendar });
    }
    if (to.startsWith('/legal')) return setNotice({ title: copy.legal.title, body: words.legal });
    nav.go(to);
  }

  function pick(to: string) {
    setMenu(false);
    jump(to);
  }

  return (
    <div className="court">
      <svg className="lines" viewBox="0 0 1400 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path d="M0 690 1400 560v340H0z" fill="#0a4569" />
        <g fill="none" stroke="#fff" strokeWidth="10" opacity=".9">
          <path d="M-20 692 1420 558M250 667l170 260M1130 585l250 330" />
          <ellipse cx="720" cy="626" rx="210" ry="62" transform="rotate(-5.3 720 626)" />
        </g>
      </svg>
      <aside>
        <p className="wordmark">{copy.app.name}</p>
        <p>
          {copy.app.tagline}. {words.aside}
        </p>
        <ToTry onPick={pick} />
      </aside>
      <div className="phone">
        <div className="strip">
          <span>{words.strip}</span>
          <button type="button" aria-expanded={menu} onClick={() => setMenu((open) => !open)}>
            {menu ? copy.common.close : words.menu}
          </button>
        </div>
        <div className="screen" ref={scroller} onClick={follow}>
          {view ? <Fragment key={view.visit}>{view.screen}</Fragment> : null}
        </div>
        {menu ? (
          <div className="sheet">
            <ToTry onPick={pick} />
          </div>
        ) : null}
        <div className="notice" role="status">
          {notice ? (
            <button
              key={notice.title + notice.body}
              type="button"
              onClick={() => {
                setNotice(null);
                if (notice.url) nav.go(notice.url);
              }}
            >
              <b>{notice.title}</b>
              <span>{notice.body}</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Demo />);
