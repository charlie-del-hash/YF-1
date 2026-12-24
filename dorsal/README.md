# Dorsal

Quedadas deportivas en Madrid: you find a plan you'll actually show up to, and
the people you'll get a coffee with afterwards.

Working codename. The product spec, data model, design brief, build plan and
compliance floor are the `0*.md` files this was built from; `CLAUDE.md` is the
repo constitution and carries the running list of decisions that have changed.

**Status: M7, and reviewed from the inside.** The whole loop: sign up, find a
plan, join it, agree the details in a live chat, turn up, say who came. Around
it, the trust-and-safety layer, weekly plans, share links with a preview, web
push, calendar export, an installable app, and a profile you can edit, export and
delete. What still needs a person is in `docs/LAUNCH.md`.

## Run it

```sh
pnpm install
cp .env.example .env.local     # fill in a Supabase project in the EU region
pnpm dev                       # http://localhost:3000
```

Without a Supabase project the app still builds and runs; every authed route
redirects to the sign-in screen, and `/kit` renders the component reference from
fixed sample data.

## Checks

```sh
pnpm typecheck && pnpm lint && pnpm test && pnpm build   # must all pass
./scripts/pgtest.sh                                      # migrations, RLS, concurrency
pnpm test:e2e                                            # signed out, phone viewport
pnpm test:e2e:dentro                                     # signed in; needs Docker
```

`scripts/pgtest.sh` is the important one. It needs no Supabase project and no
Docker — it boots a throwaway Postgres, recreates just enough of the Supabase
platform (`auth` schema, `auth.uid()`, the API roles), applies every migration
and the seed, and then asserts the things the product promises:

- anonymous callers see nothing;
- leaving is free until twelve hours out and a falta after, waitlist places are
  promoted in the order people joined, and the host's own cancellation is never
  counted against a participant;
- a plan cannot be cancelled without a reason, un-cancelled, or narrowed to
  fewer plazas than the people already in it;
- reliability history is readable only by its owner and writable by nobody;
- a non-participant cannot read a single message, write one, or forge an author,
  someone who leaves loses the thread, and blocked people vanish from it;
- the chat closes 48h after the plan ends and stays readable;
- pinning is the host's alone, there is only ever one pin, messages cannot be
  edited, and your own can be deleted for five minutes;
- a no-show is recorded only when both sides say so, a disagreement penalises
  nobody, and after 72 hours the one side that answered is trusted and marked
  as such;
- the minimum-plans gate cannot exceed two, one plaza on an ungated plan is
  held for someone with no history, and two faltas in thirty days closes the
  nearly-full plans without closing the product;
- one person sees another's record as three numbers and never as events;
- a report is visible to its author and to moderators and to nobody else, cannot
  be filed in someone else's name, and cannot be resolved by a non-moderator;
- moderation requires the admin flag and a typed reason, and writes the log
  entry in the same transaction as the change;
- the post-plan check is invisible to the host, and a "no" opens a report;
- a verification selfie is readable only by its owner and the queue, and only
  the badge survives the decision;
- blocking surfaces the plans you already share and lets you leave them for
  free, and ejects nobody;
- deleting an account deletes it — and the conversation keeps the words without
  the author, and a hosted plan is cancelled rather than vanishing;
- `solo mujeres` plans are invisible to everyone else through every query path,
  including by direct id and via the roster;
- blocked pairs disappear from each other's profiles, plans and rosters;
- `public_profiles` cannot leak gender, birth year or moderation state;
- every gate in `join_plan()` refuses for the right reason;
- twelve concurrent sessions cannot take three plazas more than three times;
- the 18+ floor holds at the database, not just at the form;
- the API can write only the columns the forms write: nobody can grant
  themselves `is_admin`, lift their own suspension, mark themselves attended,
  rewrite a plan's counters, confirm their own venue, pin or backdate their own
  message, or file a report already resolved — and every column the app does
  write is still open;
- more plazas go to whoever was waiting; a weekly plan keeps its hour when the
  clocks change; cancelling one week leaves the next one made; a finished plan
  cannot be left, moved or cancelled; and nobody is charged a falta because the
  host moved the plan;
- a suspended account cannot write, host, hold a plaza or appear on a share link;
- a rejected selfie can be sent again, a pending or approved one cannot, and a
  delivered notification stamps the subscription it reached.

Run it before any schema change lands.

## Show it to somebody

```sh
pnpm demo:build     # demo/dist: three files, no server, invented people
```

The app's own screens over an in-memory backend. `demo/README.md` has the rest.

## The database

```sh
pnpm db:seed:gen    # supabase/seed-madrid.json -> supabase/seed.sql
pnpm db:push        # apply migrations to the linked project
```

Seeded rows all carry `is_seed = true` and are meant to be deleted as real
supply arrives:

```sql
delete from plans where is_seed; delete from profiles where is_seed;
```

Seeded venues carry `verified = false`: their coordinates were written from
general knowledge and must be confirmed against a real source — OpenStreetMap,
the club's own site, the Ayuntamiento's facilities directory — before anyone is
told to meet there. The UI labels them until then.

## Point it at your Supabase project

The migrations and the seed are already applied to the project this was built
against (`qplddusqtxmkljoyxdhd`, region `eu-west-1`). For a fresh project:

```sh
pnpm db:seed:gen                 # regenerate supabase/seed.sql if the JSON changed
supabase link --project-ref <ref>
pnpm db:push                     # applies supabase/migrations in order
psql "$DATABASE_URL" -f supabase/seed.sql
```

Then, in the Supabase dashboard:

1. **Settings → API** — copy the project URL and the anon/publishable key into
   `.env.local` (see `.env.example`). The service-role key is not needed by this
   app and must never be given a `NEXT_PUBLIC_` name.
2. **Authentication → URL Configuration.** Magic links bounce silently without
   this, and the failure looks exactly like "the link is expired".

   - **Site URL** — the production origin, and the fallback when a link carries
     no `redirect_to`. Before anything is deployed, set it to
     `http://localhost:3000`; change it to the production origin the moment the
     Vercel project exists, because the fallback is where a link sends someone
     when anything else goes wrong.
   - **Redirect URLs** — add `http://localhost:3000/**` for development and
     `https://<production-host>/auth/callback` once deployed. The app builds its
     redirect as `${NEXT_PUBLIC_SITE_URL}/auth/callback`, so that variable and
     this list have to agree per environment.
   - **Do not add `https://*.vercel.app/**`.** Every entry on this list is a
     host Supabase will hand a live session token to, and that pattern is every
     site on `vercel.app`, not just yours. If preview deploys need to sign in,
     scope it to your own team: `https://dorsal-*-<team-slug>.vercel.app/**`.
3. **SQL editor** — paste `supabase/test/03-remote-check.test.sql` and run it.
   It asserts, on the real project, that RLS is enabled on every table, that
   every table carries a policy, that the seed landed in the future, that `anon`
   sees nothing, that `solo mujeres` is invisible to everyone else through every
   query path, and that `join_plan()` refuses an out-of-band level. Everything
   it writes is rolled back. Run it after any schema change.

## Configuration

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The project. EU region (Frankfurt). |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only, unused in M0. Never `NEXT_PUBLIC_`. |
| `NEXT_PUBLIC_MAP_STYLE_URL` | A MapLibre style from an EU tile provider. Not OSM's own tile servers — their usage policy forbids application use and access is withdrawn without notice. With this unset, plan detail shows the venue and a directions link instead of a map. |
| `NEXT_PUBLIC_SITE_URL` | Where magic links come back to. |

`vercel.json` pins functions to `fra1`; Vercel does not default to an EU region,
and the whole data-protection position depends on that being explicit.

## Layout

```
app/            routes. (app)/ is the authed shell; /kit is the component reference
components/     presentational only, no data fetching
features/       auth/, onboarding/, deck/, plans/ — actions, queries, schemas, components
lib/
  copy/es-ES.ts every user-facing string, and the test that keeps it that way
  levels.ts     per-sport level scales, in one place, in both directions
  time.ts       everything in Europe/Madrid
  supabase/     server, browser and middleware clients
supabase/
  migrations/   numbered SQL; every table's RLS in the same file as the table
  test/         the shim, the RLS assertions, the concurrency test
  config.toml   the local stack only; the live project's settings are in its dashboard
demo/           the app with invented people and no server
e2e/            signed out; e2e/dentro/ is signed in, against that local stack
scripts/        seed generation, the Postgres harness
docs/           the design pass: tokens, the critique, and what it changed
```
