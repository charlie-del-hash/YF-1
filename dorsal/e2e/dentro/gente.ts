import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServerClient } from '@supabase/ssr';
import { test as base, expect, type Browser, type Page } from '@playwright/test';
import type { Database, GenderDecl, SportKey } from '../../lib/database.types';

/**
 * People, plans and the clock.
 *
 * A person here is a real account that went through complete_onboarding(), with
 * a real session cookie. What a person could do in the app is done as them;
 * what nobody can — a plan that finished yesterday, a moderator — is written
 * straight into the local database.
 */
const DB = process.env.DENTRO_DB_URL ?? '';
const MAIL = process.env.DENTRO_MAIL_URL ?? '';
if (!/@127\.0\.0\.1:/.test(DB)) throw new Error('run this through ./scripts/dentro.sh');

export function sql(query: string): string {
  return execFileSync('psql', [DB, '-AtqX', '-v', 'ON_ERROR_STOP=1', '-c', query]).toString().trim();
}

export interface Person {
  id: string;
  name: string;
  api: ReturnType<typeof createServerClient<Database>>;
  cookies: { name: string; value: string; domain: string; path: string }[];
}

export async function person(
  name: string,
  opts: { sport?: SportKey; level?: number; gender?: GenderDecl; moderator?: boolean } = {},
): Promise<Person> {
  const jar = new Map<string, string>();
  const api = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => [...jar].map(([key, value]) => ({ name: key, value })),
        setAll: (all) => all.forEach((c) => (c.value ? jar.set(c.name, c.value) : jar.delete(c.name))),
      },
    },
  );
  const { data, error } = await api.auth.signUp({
    email: `${randomUUID()}@dorsal.test`,
    password: randomUUID(),
  });
  if (error || !data.user) throw error ?? new Error('no account');

  const done = await api.rpc('complete_onboarding', {
    p_display_name: name, p_birth_year: 1990, p_distrito: 'Centro', p_travel_km: 5,
    p_gender: opts.gender ?? null, p_photo_url: null,
    p_sports: [{ sport: opts.sport ?? 'running', level_norm: opts.level ?? 5 }],
  });
  if (done.error) throw done.error;
  if (opts.moderator) sql(`update profiles set is_admin = true where id = '${data.user.id}'`);

  return {
    id: data.user.id, name, api,
    cookies: [...jar].map(([key, value]) => ({ name: key, value, domain: 'localhost', path: '/' })),
  };
}

/** A plan `hours` from now. Negative is a plan that has already been. */
export function plan(
  host: Person,
  opts: { hours?: number; capacity?: number; sport?: SportKey; weekly?: boolean } = {},
): string {
  return sql(`
    insert into plans (host_id, sport, starts_at, created_at, duration_min, distrito, level_min,
                       level_max, level_display, capacity, venue_id, third_half, recurring_rule)
    values ('${host.id}', '${opts.sport ?? 'running'}',
            date_trunc('hour', now()) + interval '${opts.hours ?? 72} hours', now() - interval '20 days',
            60, 'Retiro', 1, 10, '5:30–6:00 min/km', ${opts.capacity ?? 6},
            (select id from venues where kind = 'parque' order by name limit 1), 'cafe',
            ${opts.weekly ? "'weekly'" : 'null'})
    returning id`);
}

export async function join(who: Person, planId: string): Promise<string> {
  const { data, error } = await who.api.rpc('join_plan', { p_plan: planId });
  if (error) throw new Error(error.message);
  return data;
}

/** The link in the last mail to an address. */
export async function linkMailedTo(address: string): Promise<string> {
  let link = '';
  await expect(async () => {
    const found = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`)).json();
    const mail = await (await fetch(`${MAIL}/api/v1/message/${found.messages[0].ID}`)).json();
    link = /href="([^"]*verify[^"]*)"/.exec(mail.HTML)![1]!.replace(/&amp;/g, '&');
  }).toPass();
  return link;
}

const OFFLINE = /ERR_INTERNET_DISCONNECTED|Failed to fetch RSC payload|when fetching the script/;

type Fixtures = {
  /** Opens the app as somebody, or as nobody. Fails the test on a console error. */
  as: (who: Person | null, path: string) => Promise<Page>;
};

export const test = base.extend<Fixtures>({
  as: async ({ browser, contextOptions, baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, locale }, provide) => {
    const contexts: Awaited<ReturnType<Browser['newContext']>>[] = [];
    const problems: string[] = [];

    await provide(async (who, path) => {
      const context = await browser.newContext({
        ...contextOptions, baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, locale,
      });
      contexts.push(context);
      if (who) await context.addCookies(who.cookies);
      const page = await context.newPage();
      page.on('pageerror', (error) => problems.push(`${page.url()}: ${error}`));
      page.on('console', (message) => {
        // Going offline on purpose is noisy, and is what those tests are about.
        if (message.type() === 'error' && !OFFLINE.test(message.text())) {
          problems.push(`${page.url()}: ${message.text()}`);
        }
      });
      await page.goto(path);
      return page;
    });

    await Promise.all(contexts.map((context) => context.close()));
    expect(problems, 'the console was not clean').toEqual([]);
  },
});

export { expect };
