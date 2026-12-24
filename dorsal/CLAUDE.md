# CLAUDE.md — Dorsal

Repo constitution. Read this first, every session. If a decision here changes, edit this file in the same commit as the change.

## What this is

A mobile-web app for Madrid where people find a sports plan (a *quedada*) near them, join it, and meet the group afterwards for a coffee or a caña. Working codename **Dorsal**. Spanish market, Spanish UI, Madrid-only at launch.

The user swipes on **plans**, never on people. There is no 1:1 matching with strangers. Chat exists only inside a plan.

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Framework | Next.js 15, App Router, TypeScript strict | Server Components by default; `"use client"` only where interaction demands it |
| Styling | Tailwind CSS + CSS custom properties for tokens | Tokens live in `app/globals.css`, defined once, referenced everywhere |
| DB / Auth / Realtime / Storage | Supabase, **EU region (Frankfurt)** | RLS on from the first table, no exceptions |
| Auth method | Email magic link (v1). Phone OTP behind `NEXT_PUBLIC_FEATURE_PHONE_AUTH` | Phone costs money and needs a Twilio account; don't wire it without asking |
| Maps | MapLibre GL JS + OSM-based free tiles | No Google Maps in v1 (billing + extra data processor) |
| Gestures | Framer Motion for the swipe deck | Must work with touch, mouse, and keyboard (arrow keys) |
| Hosting | Vercel | Preview deploy per branch |
| Package manager | pnpm | |
| Tests | Vitest (units, domain logic) + Playwright (one happy-path e2e per milestone) | Test the reliability/attendance rules properly — that logic is the product |

Nothing else gets added without asking. Every new dependency that talks to a network is a GDPR question, not just a bundle-size question.

## Directory shape

```
app/                  routes (App Router)
  (auth)/             sign in, callback
  (app)/              authed shell: deck, plan, chats, profile
  api/                route handlers where a server action won't do
components/           dumb UI; no data fetching
features/             feature slices: plans/, deck/, chat/, profile/, reliability/
  <feature>/
    actions.ts        server actions
    queries.ts        data access
    schema.ts         zod schemas
    *.tsx             feature components
lib/
  supabase/           server + browser clients
  copy/es-ES.ts       EVERY user-facing string, single dictionary
  levels.ts           per-sport level scales + formatting
  time.ts             all date/time in Europe/Madrid
supabase/
  migrations/         numbered SQL migrations
  seed.sql            generated from seed-madrid.json
```

## Non-negotiable rules

1. **No hardcoded user-facing strings.** They all go in `lib/copy/es-ES.ts`. If you write a Spanish string inline in a component, that's a bug.
2. **RLS on every table, written in the same migration as the table.** A table without a policy is a data leak. Test policies with an anonymous client, not just the service key.
3. **All times are `timestamptz` and rendered in `Europe/Madrid`.** Spain switches to CEST; don't do date maths in local strings.
4. **Locations are public meeting points only.** Never store or display a user's precise location. Users have a *distrito*, not an address.
5. **The service-role key never reaches the client.** Server-side only, never in a `NEXT_PUBLIC_` var.
6. **No flirty copy, no romantic framing, no dating-app iconography.** See `03-DESIGN-BRIEF.md`.
7. **Attendance rules live in one module** (`features/reliability/`) and are unit-tested. Don't scatter them.
8. **18+ only.** Age gate at signup, stored, enforced.
9. Currency `EUR`, decimal comma in display (`12,50 €`), 24-hour clock (`19:30`), week starts Monday.
10. Accessibility floor: visible keyboard focus, `prefers-reduced-motion` respected, the swipe deck fully operable without gestures, contrast ≥ 4.5:1 on text.

## Commands

```bash
pnpm dev              # local dev
pnpm build            # production build — must pass before any milestone is "done"
pnpm lint             # eslint
pnpm format           # prettier --check
pnpm typecheck        # tsc --noEmit
pnpm test             # vitest
pnpm test:e2e         # playwright, signed out, against a project that cannot be reached
pnpm test:e2e:dentro  # playwright, signed in, against a real Supabase in Docker
pnpm test:sql         # the same as ./scripts/pgtest.sh
pnpm demo:build       # the demo, in demo/dist: no server, no account, invented people
pnpm icons:gen        # regenerate the app icons from the design tokens
pnpm push:keys        # print a VAPID keypair for notifications
pnpm db:seed:gen      # seed-madrid.json -> supabase/seed.sql
pnpm db:push          # apply migrations to the linked Supabase project
pnpm db:reset         # local reset + migrate + seed
./scripts/pgtest.sh   # migrations + RLS + concurrency, against a throwaway Postgres
```

`scripts/pgtest.sh` needs no Supabase project and no Docker: it boots a local
Postgres, applies `supabase/test/00-supabase-shim.sql` (which recreates the
`auth` schema, `auth.uid()` and the API roles), then the migrations, the seed
and the assertions in `supabase/test/`. Run it before every schema change lands
— it is the only thing standing between a policy edit and a data leak.

## Definition of done (every milestone)

- `pnpm typecheck && pnpm lint && pnpm build && pnpm test` all pass
- `pnpm test:sql`, `pnpm test:e2e` and `pnpm test:e2e:dentro` all pass. CI runs all of it on every push that touches `dorsal/`
- The new happy path works on a 390px-wide viewport with a thumb, not just a mouse
- RLS verified for any new table by querying as an anon and as a non-owner user
- No new user-facing string outside the copy dictionary
- Empty, loading and error states exist for every new screen — not "TODO"
- One commit per slice, message explains the *why*
- `CLAUDE.md` updated if a decision changed

## Working style

- Plan before building. Show the plan, wait for approval, then build.
- When the spec is wrong, say so and propose the fix. Don't silently implement something worse.
- Prefer deleting code to adding flags.
- When you're unsure whether something is a v1 concern, check `01-PRD.md`'s out-of-scope list before asking.

## Glossary (use these words in code and UI)

| Term | Meaning |
|---|---|
| **quedada / plan** | A scheduled sports session someone can join. The core object. |
| **dorsal** | A user's profile. Numbered like a race bib. |
| **Palabra** | Reliability score based on attendance. |
| **tercer tiempo** | What the group does after the sport: café, caña, brunch, or nothing. |
| **anfitrión/a** | The person who created the plan and confirms attendance. |
| **plazas** | Remaining spots in a plan. |
| **nivel** | Skill/pace level, scale differs per sport. |


---

## Decisions taken or changed while building M0

Recorded here rather than in a commit message, per the rule at the top of this
file. Each one is a deviation from the attached spec, with its reason.

**1. The 18+ rule is a trigger, not a CHECK constraint.** `02-DATA-MODEL`
specifies `check (birth_year <= extract(year from now()) - 18)`. Postgres
rejects that: CHECK expressions must be immutable and `now()` is not. The rule
is enforced by `enforce_adult()` on insert and on update of `birth_year`, and
tested in `supabase/test/01-rls.test.sql`.

**2. The profile row is created at the end of onboarding, not by a signup
trigger.** `display_name`, `distrito` and `birth_year` are NOT NULL and are only
collected during onboarding, so a trigger-created row would need placeholders —
and a placeholder profile is indistinguishable from a real one on a plan roster.
"No profile row" is the honest representation of "signed up, hasn't onboarded",
and it is what every redirect in the app keys off.

**3. Read policies require a JWT subject.** Writing the RLS tests showed that a
session holding the `authenticated` role with no subject could read every
`todos` plan. PostgREST should never produce that state, but "should never
happen" is not an access control. Every read policy now begins with
`(select auth.uid()) is not null`.

**4. `blocks` ships in migration 0001**, ahead of the M4 slot in the build plan,
because the `profiles` and `plans` read policies are written in terms of it.

**5. The deck has a list view as well as a card stack.** Same queue, same
`Me apunto`, same server action. The card stack is the briefed interaction; the
list is there because the swipe deck's premise — abundant, interchangeable,
always-available inventory — does not describe sports plans, which are scarce,
perishable and constrained by time, place and level. The design brief already
requires the deck to work without gestures, so this costs almost nothing and
turns an argument into something two users can be shown. The preference is
remembered per device.

**6. Map tiles come from a configured provider, never `tile.openstreetmap.org`.**
The OSMF tile usage policy prohibits application use and says access will be
withdrawn without notice, so the "free OSM tiles" line in the stack table is an
outage with a delay on it. `NEXT_PUBLIC_MAP_STYLE_URL` points at any
MapLibre-compatible EU provider (MapTiler, Stadia, Jawg, Protomaps). With no key
set, the plan detail degrades to the venue name plus a directions link instead
of a grey box.

**7. The deck sorts by distrito, it does not filter by kilometres.** A viewer
has a distrito and never coordinates (`05-RGPD` §3), so "within `travel_km`"
cannot be computed without Madrid's distrito boundaries. Until those are loaded
from a real source, own-distrito plans sort first and the rest follow by start
time. The slider is stored and honoured as intent; it is not yet a radius, and
the code says so where it happens.

**8. The 12–24h cancellation window is free.** `02-DATA-MODEL` leaves the exact
rule to be decided. Someone cancelling 18 hours out has given the host most of a
day to refill the plaza, and penalising that teaches tentative newcomers — the
primary user — not to join in the first place. The falta starts under 12 hours,
where a plaza realistically cannot be refilled. In `lib/time.ts`, tested.

**9. Seed plans are emitted as a whole-week offset computed at apply time**,
rather than as the fixed September dates in `seed-madrid.json`. Fixed dates
produce an empty deck the moment that week passes, and `plans.future_start`
rejects the insert outright. Shifting by whole weeks keeps weekdays and times
intact — the Sunday pachanga stays on Sunday.

**10. `@supabase/ssr` is on 0.12.x, not 0.5.x.** The older release's generics
do not line up with supabase-js 2.114, which silently degraded every typed
`rpc()` argument to `undefined`.

**11. Not yet built after M0, and deliberately:** the photo upload in onboarding
(the field is present and explained; storage bucket policies are their own
slice), chat, Palabra, report/block UI.

---

## Decisions taken or changed while building M1

**12. `reliability_events` ships in migration 0002**, ahead of its M3 slot, for
the same reason `blocks` came early: `leave_plan()` has to record what a
cancellation cost at the moment it happens, and that is not reconstructable
afterwards. The table and its RLS are here; the derived view, the display and
the gates are still M3.

**13. The 12-hour rule exists once, in SQL.** `leave_cost()` is the only
definition, and the plan screen asks it rather than working the answer out in
the browser, so the sentence someone agrees to on the confirmation and the row
written to their history cannot disagree. `cancellationCost()` was deleted from
`lib/time.ts` for this reason — a second implementation of a rule is a second
answer waiting to happen.

**14. `solo mujeres` plan creation ships in M1**, ahead of its M4 slot. The RLS
policy, the deck filter and the invisibility tests already existed after M0, so
a create form that could not produce the one plan type the filter offers would
have been incoherent. Creation is gated on the host having declared `mujer`, in
the server action and against the same column the read policy keys off. What is
still M4: the report/block UI, selfie verification and the moderation queue.

**15. Cancelling a plan does not notify anyone yet.** The reason is required by
the database and surfaced on the plan and in `Mis planes`, and the form says in
as many words that the host still has to tell the group. Web push is M2;
pretending otherwise would be worse than the sentence admitting it.

**16. Filters live in the URL, not in component state.** A filtered deck can
then be shared, bookmarked and reloaded, and the filters are applied to the
query rather than fetched-then-hidden. The `Nivel` filter is `Mi nivel`
(default) or `Todos los niveles`; plans outside the viewer's band are marked
`Fuera de tu nivel` on the card, because `join_plan()` will refuse them and a
deck full of silent dead ends is worse than one that says so.

**17. `min_plans_required` is not in the create form.** The column, the gate and
its test exist, but hosts cannot set it until M3 ships the reserved-plaza rule
for newcomers alongside it. A gate without the escape hatch is the catch-22 the
audit warned about.

**18. Native date and time inputs render in the browser's UI language**, which a
page cannot set — so the create form echoes the chosen moment back in Spanish
(`sábado, 12 de septiembre · 19:30`). That also confirms the Madrid instant the
host actually picked, which is the part that would otherwise be invisible.


---

## Decisions taken or changed while building M2

**23. `chat_reads` is its own table.** Unread state could have been a column on
`plan_participants`, except the host has no participant row — `join_plan()`
refuses the host of a plan — and a host with no unread count for their own plan
is the kind of special case that becomes a bug. One table keyed on (user, plan)
covers everyone.

**24. Blocks apply to the thread, not just the roster.** "You will not see each
other" has to include the chat, or blocking someone you share a plan with
achieves nothing. Whether a block should eject one of them from the shared plan
outright is a real question and it is M4's.

**25. There is no UPDATE policy on `messages` at all.** No edits, because a
message someone has acted on must not change under them; deleting your own
within five minutes covers autocorrect and the wrong-window case. Pinning is
therefore a `security definer` function rather than a column write, which is
also what stops a message's author pinning themselves.

**26. "Auto-archives (read-only, then hidden)" is implemented as read-only.**
The chat stops accepting writes 48h after the plan ends and stays readable —
what the group agreed about the meeting point is worth keeping. There is no
separate chat list to hide a thread from in v1; a thread lives inside its plan,
so "hidden" has nothing to mean yet. Revisit if a chat list ever exists.

**27. Web push is NOT built, and this is the honest gap in M2.** It needs a
network-touching dependency (`web-push` or equivalent) to sign VAPID and encrypt
payloads, a `push_subscriptions` table, a service worker, and a deployed origin
over HTTPS to test against — none of which can be verified from a container that
cannot reach the internet. Rule 1 of the stack table also says no new dependency
that talks to a network gets added without asking, and a push endpoint is a
third party receiving a user identifier, so it is a `05-RGPD` question as well
as a bundle one. Unread counts are in and visible on `Mis planes` and the plan;
the notification that makes them arrive without opening the app is the piece
still missing, and the audit's point about iOS PWA push stands: it only works
once the app is installed to the Home Screen, which is M6.

---

## Decisions taken or changed while building M3

**28. The minimum-plans gate is capped at two, in the database.** 02-DATA-MODEL
allows up to ten. The pre-build audit is right that this is a catch-22: the
people most likely to be gated out are exactly the ones 01-PRD names as the
primary user — someone who has just moved to Madrid and has no history anywhere.
Two filters drive-by joins and clears in two weekends.

**29. One plaza on an ungated plan is held for someone with no history.** The
gate alone was never enough: an ungated plan that fills with regulars is just as
closed to a newcomer as a gated one. On plans with `min_plans_required = 0` and
capacity ≥ 4, an established user who arrives for the last plaza is
**waitlisted, not refused** — the plaza opens to them if no newcomer takes it.
Below capacity 4 nothing is reserved, because one plaza is then a quarter of
the group.

**30. Palabra cannot render a score at anyone.** `features/reliability/palabra.ts`
produces one of three strings and by construction cannot produce a rank, a
badge, a colour or a comparison. The case that decided its shape: someone who
committed and did not turn up. "Nuevo por aquí" would be a lie, and
`0 planes · 0% asistencia` is the most public shaming this product could do, so
they read as `Todavía sin planes` — true, and not a verdict. A future screen
wanting "top hosts this month" has to go around this module, and that should be
a conversation rather than a commit.

**31. Both attendance answers are weighted the same.** `Sí, fui` was styled as
the primary action and `Al final no pude` as secondary, which nudges people
toward the answer that flatters them — in the one place in the product where the
data has to be honest rather than encouraging. Both are secondary now.

**32. Settlement is lazy, because there is no scheduler.** The 72-hour rule is
applied by `settle_my_overdue_plans()` when someone who was in the plan opens
`Mis planes`. It is idempotent and cheap. A cron would do this properly and
should, once there is somewhere to run one; until then a record cannot sit
unresolved for ever just because nobody ran anything.

**33. A disagreement penalises nobody and is logged.** Three `disputed` events
is the threshold 01-PRD sets for a human to look, and the queue that human works
from is M4's. The data is being collected now so the queue has something to show
when it exists.

**34. The cooldown closes the full plans, not the product.** Two faltas in
thirty days means no joining plans already at 80% capacity — the ones where
someone would be left standing. Everything emptier stays open, which is what
makes it a cooldown rather than a ban.

---

## Decisions taken or changed while building M4

**35. Blocking ejects nobody.** The case that matters is blocking someone you
are about to stand in a park with, and both obvious answers are wrong. Ejecting
the blocked person is weaponisable — block a rival, free a plaza, remove someone
from a plan they committed to — and it tells them they were blocked. Doing
nothing leaves two people who cannot see each other turning up to the same
meeting point. So `block_user()` returns the upcoming plans now shared and the
blocker decides for themselves; `leave_plan_safety()` makes that exit free,
because 01-PRD's own copy says "sal del plan sin dar explicaciones".

**36. A deleted account leaves the plan and the conversation standing.** The
test caught this: `plans.host_id` cascaded, so deleting an account deleted every
plan that account had hosted, and with them the roster and the whole chat, for
everyone else who had been there. Both foreign keys are now `on delete set
null`, and 0007 cancels the host's future plans first so people find out.
Messages keep their words and lose their author, which is the decision 05-RGPD
§5 asks to be made in advance, and the privacy policy says so in as many words.

**37. There is no cookie banner, and the cookies page explains why precisely.**
The only client storage is the Supabase session cookie and one UI preference the
user chose themselves (cards or list), both exempt. A banner where there is
nothing to consent to trains people to dismiss banners. The page also commits to
what happens the day that changes: reject exactly as easy as accept.

**38. The legal pages are drafts, and say so on the page.** The operator's
identifying details are visible `[PLACEHOLDERS]` rather than invented — a
plausible-looking fake NIF would be worse than an obvious gap. 05-RGPD is right
that a Spanish abogado has to review these; what is done here is the useful
half, which is writing down the decisions the code actually makes.

**39. Verification is manual, and the schema cannot become otherwise by
accident.** Nothing in it compares two images. The selfie is a path to a private
object, `moderate()` clears that path in the same statement as the decision, the
server action deletes the bytes, and only the badge survives. 05-RGPD §2 is the
reason: a person comparing two photographs is not biometric processing, and an
algorithm doing it is Article 9 data with a DPIA attached.

**40. Every moderation action carries a typed reason and is logged in the same
transaction.** A moderation log without a why is not a log, it is a list of
things that happened to people.

**41. `/admin` is a 404 for everyone else, not a 403.** Someone who is not a
moderator has no business learning the screen exists, and its contents are the
most sensitive rows in the database.

**42. The post-plan check is asked once per plan and never by the host.** Asking
after every plan trains people to tap through it, which destroys the value of
the rare "no"; and the promise that the host cannot see it is on the screen,
because that is what decides whether anyone says anything at all.

**43. Still outstanding: profile photo upload.** It was deferred in M0 and is
still deferred. The `dorsales` bucket and its policies exist, but nothing
uploads to it — which means a reviewer comparing a selfie against a profile
photo currently has nothing to compare it to, and verification only confirms
that a real person took a selfie. This is the next thing worth doing, and it is
not on the M5 list. **Resolved after M5 — see decision 51.**

---

## Decisions taken or changed while building M5

**44. Time-to-fill is a stamped column, not a derived number.** It is
reconstructable from the participant history right up until someone leaves the
plan, and then it is gone. `plans.filled_at` is written by the counts trigger
the first time a plan reaches capacity and is never rewritten — dropping below
capacity again does not reset it, because the question is "how long did this
take to fill", not "is it full now". `fill_metrics()` reads it, is
moderator-only, and excludes seed plans.

**45. Measuring the product needed no analytics vendor.** M5's definition of
done is that median time-to-fill is *measurable*, and four numbers computed in
Postgres from rows already kept answers it. Adding a third-party analytics SDK
would have been a new processor receiving every user's behaviour (`05-RGPD` §1)
to learn something the database already knows. If a vendor is ever proposed, it
is a conversation before it is a commit.

**46. Recurring means weekly, and nothing else.** `recurring_rule` existed from
0001 and was unused. A full RRULE is more than any host here has asked for; the
thing they have is a fixed weekly session. A check constraint refuses anything
but `'weekly'`, and occurrences share a `series_id` so "the Sunday pachanga" is
one thing with a history rather than forty unrelated rows.

**47. The next occurrence is created lazily, when the host opens `Mis
planes`.** Same reason as attendance settlement (decision 32): there is no
scheduler in this project. `materialise_my_recurring()` is idempotent — a
series that already has a future occurrence gets nothing — and catches up if
the host has been away for weeks. Copying a plan never inherits the weekly
flag, so a host who duplicates a fixed session gets one more occurrence rather
than a second series rolling forward beside the first.

**48. The rescue list is the only query that reaches past a left swipe.**
01-PRD asks for exactly this, and the justification is narrow: passing on one
Tuesday run is not a standing instruction about running, and the plan being
short of people two days out is new information. It stays honest by never
reaching past a *right* swipe or an existing membership, only returning people
whose level actually fits, and never showing a `solo mujeres` plan to anyone
who cannot see it. It appears in exactly one place — the end of the deck, where
there is nothing else to show and the second look is earned.

**49. A share link is the only page that renders without a session, and the
database decides what it may say.** `public_plan_preview()` refuses
`solo_mujeres` plans outright rather than filtering them, because a URL
travels; and it returns no roster, no coordinates and no meeting note. The page
does no filtering of its own — there is nothing left to filter. `/p/:id` is
open in the middleware for the same reason: the gate would turn a shared plan
into a sign-in wall, which is the opposite of what a share link is for.

**50. `anon` could execute every function in the schema, and now executes
one.** Postgres grants EXECUTE on a new function to PUBLIC, and Supabase's
`anon` inherits PUBLIC — so every `grant execute … to authenticated` written in
migrations 0001–0008 read like a decision and was not one. Most of it was noise
rather than exposure (anything touching a person's own data opens by refusing a
null `auth.uid()`), but three read-only helpers written for use inside RLS
policies answered anyone who asked: `is_blocked()` exposed the block graph for
any pair of ids, `completed_plan_count()` anyone's attendance count, and
`has_verified_selfie()` whether a given id had sent us a photograph of their
face. Migration 0009 revokes the lot, grants back deliberately, guards those
three, and sets default privileges so the next function starts closed.
`supabase/test/08-privileges.test.sql` pins the anon-executable set to exactly
what it should be, by asking the catalogue rather than reading the grants —
which is how this was found in the first place.

**51. The profile photo exists now, and it is a path rather than a URL.** It
was deferred twice (decisions 11 and 43) while the onboarding copy went on
promising it — "puedes añadirla luego" under no control at all, which a
walkthrough of the live deploy caught. `dorsales` stays private, so
`profiles.photo_url` holds `<user id>/perfil` and every render mints a
short-lived signed URL, batched per roster. The column keeps its misleading
name; `features/profile/schema.ts` refuses anything that is not that exact
shape, and a test says why — validating it as a URL would accept a link to
somebody else's server and turn every profile render into a request to it.

**52. Blocking now covers the photograph.** 0006 let any signed-in caller read
any object in `dorsales`, and paths are `<user id>/perfil` with ids visible on
every roster — so anyone who had seen an id could fetch the face of someone who
had blocked them, while the app refused to return that profile at all. 0010
narrows the read to objects owned by a profile that is neither suspended nor in
a block with the viewer. Found while building decision 51: a bucket-wide read
policy is fine right up until the path is predictable.

---

## Decisions taken or changed while building M6

**53. Web push is written out, not pulled in.** M2 deferred it partly because
`web-push` would be a new dependency, and the stack table says a dependency is
a data-protection question before it is a bundle-size one — this one would sit
in the path of every message the product sends. RFC 8291 over RFC 8188 is about
sixty lines of `node:crypto`, and being ours means it is tested against **the
RFC's own published vector** (`lib/push/encrypt.test.ts`) rather than trusted.
That matters more than usual here: a mistake in this code produces a
notification the browser silently drops, with no error anywhere.

**54. Every notification is sent by the person who caused it.** There is no
scheduler and no job runner (decision 32), so the send happens inside the
server action that did the thing. That constraint turned out to be a feature:
each notification goes out with the sender's own permissions, so the database's
existing rules about who may see whom apply to notifications too, with no
second set of checks to keep in step. `push_targets_for_plan()` cannot be
pointed at a user id — only at a plan the caller is in — and a block stops a
notification exactly as it stops everything else.

**55. The one exception is the waitlist promotion, and it marks itself.**
"Se ha caído alguien y tienes plaza" has existed as a string since M1 with
nothing able to deliver it: promotion happens inside `leave_plan()` under a row
lock and the promoted id comes back to nobody. A trigger stamps
`promoted_at`, and `notify_promotion()` claims and clears it in one statement,
so it is sent once however many people ask — normally by the person who left,
one statement later. A trigger rather than an edit to `leave_plan()` and
`leave_plan_safety()`, so it also covers whatever promotes somebody next.

**56. Permission is asked by a tap, on `Mi cuenta`, never on arrival.** A
browser-level notification block is permanent and cannot be undone from inside
the app, so asking at the wrong moment does not cost one notification, it costs
all of them. With no VAPID keys configured the panel does not render at all:
the feature is absent rather than broken.

**57. The service worker caches no page that has anybody's data on it.** Only
the offline page and content-hashed build output. Every screen here is
somebody's roster, chat or profile, and a worker that served a stale one — or
served one person's page to the next person on the device — would be a worse
bug than any amount of offline breakage. The e2e run asserts the cache list
rather than trusting the comment.

**58. `ALTER DEFAULT PRIVILEGES … REVOKE EXECUTE … FROM PUBLIC` does nothing,**
and decision 50's claim that it would close future functions was wrong. In
Postgres 16 it records no `pg_default_acl` row and has no effect; 0011 added
five functions and `08-privileges.test.sql` found every one of them open to
`anon`. What actually holds the line is an explicit revoke at the end of each
migration that adds a function, and the test that fails when one is forgotten —
which is the mechanism that caught this. The line stays in 0009, corrected in
its comment, because deleting it would hide the lesson.

**59. The cookies page changed, because what is stored changed.** Decision 37
said the only client storage was the session cookie and one UI preference.
There are now two preferences, a service-worker cache of the logo, the fonts
and the offline page, and — if someone turns them on — a push subscription. All
still exempt, none of it sent anywhere, and the page says so specifically
rather than keeping a claim that had quietly stopped being true. The privacy
policy gained a section naming the push service as a recipient and saying
exactly what it can and cannot see.

**61. `/kit` now renders every component the authed screens are made of.** A
walkthrough of the live deploy reported React #418 — a hydration mismatch — on
every load of `/planes` and `/mi-cuenta`, and it could not be reproduced here,
because nothing was watching: the e2e suite asserted what was on the screen and
ignored what the console said about it. Those two screens need a session and
this container cannot reach Supabase, so the components they are made of were
added to the reference instead — the deck, the install prompt, the
notifications panel, the account panel, verification — and `e2e/consola.spec.ts`
now fails the build on any console error, page error or failed request on every
page reachable without signing in. All clean, which means the mismatch is
somewhere those components are not: the authed shell, the session, or the
reporting browser itself. Unreproduced, and not guessed at.

**62. There is a favicon, because its absence was hiding things.** Every page
load asked for `/favicon.ico` and got a 404 — in exactly the place a person
looks for real errors. `app/favicon.ico` rather than `app/icon.png`: Next
serves the latter through a `<link>` it injects with a script after parse, by
which time the browser has already asked for `/favicon.ico` and been refused.
Generated by the same script as the app icons, as an ICO wrapping a PNG.

**63. Asking for notification permission can never trap the panel.** The
walkthrough found `Activar avisos` stuck on "Activando…" for ever:
`Notification.requestPermission()` had not settled, because the browser was
suppressing the prompt. Exactly the failure decision 19 fixed for the sign-in
form, in a new place. Now: a distinct `asking` state that says the browser is
mid-question and offers a way out; a focus listener that reads the browser's
own record of the answer, for when the promise never settles but the person did
answer; and dismissing is no longer reported as blocking, which was both untrue
and a dead end.

**60. Still not done after M6.** No `screenshots` or `shortcuts` in the
manifest — both want real screens rather than placeholders, and an install
dialog with a broken thumbnail is worse than one without. No notification for a
new plan matching your filters, which is the one people will ask for and which
needs a scheduler or a trigger-driven fan-out that this project does not have.
And push itself has been verified only as far as a container with no network
can verify it: the crypto against the RFC vector, the shell against a real
browser. The round trip through Google's or Apple's push service to a real
phone has to be done by hand on the deploy.

---

## Decisions taken or changed while building M7

**64. The reliability view was readable by anyone with the publishable key.**
`user_reliability` aggregates `reliability_events` into per-person counts —
attendances, commitments, faltas in the last thirty days, disputes — so that
`public_palabra()` can reduce it to the three sanitised numbers decision 30
allows. It was created without `security_invoker`, so it ran with its owner's
rights and ignored the RLS on the tables underneath; Supabase's default grant
of SELECT to `anon` did the rest. `GET /rest/v1/user_reliability` returned one
row per account in the system. That is the raw material for exactly the rank,
badge, colour and comparison decision 30 says the product cannot produce, plus
the disputes column that 05-RGPD treats as a moderation record. 0012 makes the
view `security_invoker` and revokes it from both API roles — nothing selects it
directly except two security definer functions, and nothing should.

Found by Supabase's own database advisors, which had never been run. The single
`ERROR` in that report was this. Worth running after every schema change.

**65. Views are now covered by the privileges test.** The rule that catches
this class is structural rather than case-by-case: no view in `public` may
exist without `security_invoker=on`. `08-privileges.test.sql` asserts it from
the catalogue, the same way it asserts the anon-executable function set — which
is twice now that a Supabase default grant has decided something nobody chose.

**66. Example plans refuse to be joined, rather than being deleted.** The seed
is shifted forward by whole weeks at apply time (decision 9), so it is
permanently in the future and was permanently joinable — hosted by ten profiles
that do not correspond to people. Everything else in this product is designed
around a physical failure mode; a seed plan is the one case where standing
alone in a park is guaranteed for everyone who joins. The card has said
`Plan de ejemplo` since M0, and a label is not a control.

Deleting the seed is what a launch checklist would normally say, and it is the
wrong trade at three real accounts and one real plan: it leaves the next person
to sign up looking at an empty app. So 0013 refuses the join in `join_plan()`,
clears the memberships real people had already taken on example plans, and the
deck and detail screen both say why rather than offering a button the database
will reject. `docs/LAUNCH.md` has the deletion for when the city has plans of
its own.

**67. Rewriting a function from memory nearly removed two rules.** The first
draft of 0013 reproduced `join_plan()` from memory with the seed check added,
and silently dropped the two-falta cooldown (decision 34) and the `swipes` row
that stops a joined plan reappearing in the deck. Neither would have failed a
test that existed at the time. The migration now carries the live definition
verbatim with four lines added, and says so at the top. When a change is one
line inside sixty, fetch the sixty.

**68. `cooldown` was never mapped to a message.** `joinErrorMessage()` had no
case for it, so someone in a cooldown got the generic "something went wrong"
instead of the sentence that had been written for them since M3. Found while
adding `seed_plan` beside it.

**69. There is a moderator.** `dorsal 1000`. Until now `/admin` was a 404 for
everybody, which meant every report and every verification submitted since M4
had no queue anyone could open. Nothing in the app grants the flag and nothing
should — decision 41 — so it stays a deliberate statement in the SQL editor,
recorded in `docs/LAUNCH.md`.

---

## Decisions from the review after M7

**70. A person may write only the columns the form writes.** Every own-row
policy in the schema said *whose* row may be written and nothing about *which
columns*, so `update profiles set is_admin = true where id = auth.uid()` was
one REST call with the publishable key — and `is_suspended = false`, undoing a
moderator. `participants_update_own` let a participant mark themselves
`attended`, answer the roster for the host through `host_marked`, or move from
`waitlist` to `joined` past the plaza held for a newcomer; a host could rewrite
`joined_count`, `filled_at` and `created_at`, and cancel with no reason past
`cancel_plan()`; anyone could insert a `verified` venue, pin their own message
by inserting it pinned, backdate one, or file a report already `actioned` and
`resolved_by` a moderator. Every one of those was reproduced against the shim.
None is reachable from the app, which writes through functions or sends a
fixed set of columns — but the app is not the API surface, PostgREST is.
Migration 0014 revokes table-level INSERT and UPDATE from the API roles and
grants back exactly the columns the app writes; a request naming any other
column is refused before RLS is consulted. `10-column-privileges.test.sql`
asserts both halves from the catalogue — nothing forbidden is open, nothing
the app writes is closed — and then tries the writes anyway. Found by asking
what the API *could* write rather than what the app *did* write: the third
time, after decisions 50 and 64, that a default grant decided something nobody
chose.

**71. Tables only functions write are read-only to the API.**
`plan_participants`, `reliability_events` and `moderation_actions` have no
INSERT, UPDATE or DELETE for `authenticated` at all, and the two participant
UPDATE policies are gone: they had no caller inside the app and, it turned
out, one caller outside it. A policy nothing calls is a door kept open for
whoever finds it.

**72. The counts trigger runs as the owner.** Found while reproducing decision
70: a participant's direct update fired `sync_plan_counts()`, which then
updated `plans` under the *participant's* policies and changed nothing,
silently. Four rows said joined; the card said three. Every write path that
remains runs as the owner already, and 0014 makes the trigger `security
definer` so its own write never again depends on who fired it.

**73. A selfie is submitted by a function, and a rejected one can be sent
again.** The verification panel upserted its row, and the retry after a
rejection is an UPDATE that only the moderator's policy allowed — so `Probar
otra vez` failed with an RLS error for everyone it was shown to, since M4.
`submit_selfie()` (0015) is the one way in: once while a review is pending,
never after an approval, and a resubmission clears the previous verdict and
restarts the clock. The direct INSERT policy went with the upsert.

**74. `last_ok_at` is stamped through a function.** `sendPush()` bumped it with
a plain update as the sender, which `push_own_update` narrows to the sender's
own rows: for every notification that went to somebody else it matched nothing
and said nothing, so the column only ever recorded test notifications.
`touch_push_endpoints()` (0016) has the same shape and the same justification
as `forget_push_endpoint()`: the sender is the only code that learns the
outcome and is not the owner of the row.

**75. Two things the chat said that were not true.** A message arriving over
Realtime was stamped with the moment the tab heard about it, because the
handler read `createdAt` from a row that has `created_at`. And
`deleteMessage()` reported success when the five-minute policy had matched
nothing, so the thread dropped a message everyone else could still see — it
now returns the deleted row or a sentence saying the window has passed.

**76. The format check has never been green.** `pnpm format` fails on 54
files because the source is written with hand-aligned tables and short
multi-key lines that Prettier reflows. It is not in the definition of done and
nothing here changes that; it is recorded so nobody spends an hour discovering
it. Either reformat everything in one mechanical commit or drop the script —
not this review's call.

---

## Decisions from going inside

Until December 2026 nothing had ever looked at a signed-in screen except a
person on the live site: this container cannot reach the real project, and
`/kit` renders components without a session. A Supabase in Docker can be reached,
and every serious fault below was found within an hour of having one. (77 closed
the site on 2026-12-17, on the `dorsal` branch only, and was undone on
2026-12-24.)

**78. The chat had never been live, for anyone.** The channel was joined before
the browser client had read the session, and the client builds the join message
once: it joined as nobody, was told `SUBSCRIBED`, and RLS then correctly
delivered nothing. Every message arrived on the next page load. The channel now
waits for `realtime.setAuth()`. Two more holes behind it: a `DELETE` listener
filtered on `plan_id` matches nothing, because a deleted row arrives as its id
alone; and `SUBSCRIBED` comes before the feed has started, seconds before on a
project that was asleep. So the thread is read again when the feed says it is
running (`system`), when the network returns, and when somebody comes back to
the tab.

**79. The signed-in suite signs up real people.** `e2e/dentro/` runs the
production build against a real local Supabase: accounts made through the API,
real cookies, real Realtime, real mail. Nothing is mocked, because everything it
exists to catch lives in the joins between those. Each test makes its own people
and plans, so they run in parallel; `as()` fails a test on any console error,
which is decision 61's lesson applied to the half it could not reach.
`scripts/dentro.sh` refuses any database that is not on 127.0.0.1.

**80. A shared plan survives signing up.** `/auth/callback` dropped `?volver=`
for anyone without a profile — which is nearly everyone who opens a share link —
so they finished onboarding in the deck, without the plan they had come for.
`lib/return-path.ts` is the only thing that decides what `volver` may be.

**81. Changing a plan tells the people in it, in the thread.** A host could move
Saturday's plan across the city and nobody would hear. The message is written
into the chat as the host — it reaches everyone, it is there next time they open
the app, and it counts as unread — and a notification goes to whoever turned them
on. The form says so before they save. And the change costs nobody a falta: for
a day after it, whoever had already joined may leave for free (0017). The same
for somebody lifted off the waitlist with less than twelve hours to go.

**82. Cancelling a weekly plan asks which it is.** It used to end the series
without saying so. Rain cancels one Sunday and a knee cancels the pachanga; both
are common and guessing wrong is expensive either way. There are two buttons, and
each says what it does. "Solo esta semana" makes the next one there and then.

**83. A week is a week on the clock.** `materialise_my_recurring()` added 168
hours, so a 19:30 session came back at 18:30 after the clocks changed — rule 3,
broken in SQL. The week is now added to Madrid's wall time.

**84. Suspending somebody takes them out of what is coming.** `is_suspended` was
checked by `join_plan()` and by nothing else, so a suspended account could write
in its chats, create plans and have them on share links. Their upcoming plans are
now cancelled with a reason and their plazas released. Before, those plans simply
vanished from the app for the people signed up to them. Lifting a suspension does
not bring the plans back.

**85. The audience is fixed once somebody has joined.** In both directions: to
`solo_mujeres` hides a plan from a man who is going to it, and to `todos` opens to
everyone a plan women joined because it was not. Creating one is now refused by
the insert policy too, and not only by the form.

**86. What has started is history.** A finished plan cannot be left, edited,
moved or cancelled. Leaving one used to record a falta for somebody who had been
there. Cancelling stays possible until the plan ends, because a storm ten minutes
in is a reason.

**87. Functions nobody may call live in `private`.** Every migration ends by
granting EXECUTE on all of `public` to `authenticated`, so a revoke there lasts
until the next one. `private` is not served by PostgREST and no API role can use
it.

**88. The profile can be edited.** `Podrás cambiarlo luego` was on the sign-up
screen from M0 with nothing behind it. It saves through `complete_onboarding()`,
which is one transaction. Gender can be changed too: it is the person's own
declaration and theirs to correct, and it opens nothing that signing up again
would not. The year of birth cannot.

**89. A subscription belongs to the browser, not to the session.** Signing out
left it there, so chat messages went on lighting up a phone nobody was signed in
on. `forgetThisDevice()` runs before signing out and after deleting the account.

**90. Deleting the account deletes the profile photo.** The selfie was removed
and `dorsales/<id>/perfil` was not. Accounts deleted before this may have left
one behind: `docs/LAUNCH.md` has the query that finds them.

**91. A calendar file, and nobody's calendar API.** `/planes/:id/calendario` is
RFC 5545 written out, for the same reason web push is (decision 53): no new
processor, and the phone does the reminding this project has no scheduler for.

**92. A shared link has a picture.** `opengraph-image.tsx` draws the plan card
with the app's own two typefaces, from `assets/fonts`. Those files are read from
disk, so `next.config.ts` has to name them or they are not deployed.

**93. The hydration error of decision 61 is explained, and fixed.** It was never
the browser. The page inside the shell can still be on its way when React starts
hydrating, and a piece that has not arrived as the *direct* child of an element
makes React begin that element a second time with its place already moved on: it
compares `<main>` with `<main>`'s own first child, calls the server's HTML wrong,
and throws the screen away. About 7 loads in 300 on a busy server, none on an
idle one, which is why it could not be reproduced by looking at it. The keyed
`<Fragment>` in `app/(app)/layout.tsx` is the whole fix — without the key it is
dropped before it is sent. Found by making the built bundle say which element it
had tripped on.

**94. A server action is run with `useAction()`, and nothing else.** On a busy
server, about once in forty, an action worked and the screen never showed it: a
plan cancelled in the database went on offering to be cancelled. The action's
reply carries the new page in pieces, and the React inside Next 15 loses one that
lands while it is in the middle of rendering — `pingSuspendedRoot` neither uses
it nor writes it down — so the update waits for ever for something it already
has. Every 15.5 release ships that build, 15.5.31 included; the one in Next 16
has the missing line. `lib/use-action.ts` makes React look again while an answer
is pending, and keeps the callback inside the transition. Two earlier theories
were wrong and are worth not repeating: a redundant `router.refresh()` (removing
it made things worse, because it was an accidental second look) and the callback
running outside the transition (fewer failures, not none).

**95. Blocking somebody refreshes nothing until the question is answered.** The
offer to leave a shared plan without a falta (decision 35) is asked from a menu
inside the blocked person's row, and `blockUser()` revalidated the page, which no
longer had that row. The offer was on screen for a fraction of a second. It had
been that way since M4, with SQL tests proving that the exit nobody could reach
was free.

**96. Still open: a plan whose host is blocked disappears for whoever stays.**
`plans_read` hides every plan by a blocked host, both ways round. So a host who
blocks a participant makes the plan vanish from that person's app without a word,
and if they do not turn up it is a falta: the silent ejection decision 35 set out
to avoid. Showing them the plan without its host would fix it and would also hint
at the block. That is a product decision, and it has not been taken.

**97. Upgrading to Next 16 is worth a session of its own.** It is the real fix
for 94, and possibly for 93, both of which are worked around here. The suite in
`e2e/dentro` is what makes it a reasonable thing to try. Not done in this pass:
the stack table says 15, and a major version is a decision.

**98. The demo is the app, or it is nothing.** Showing Dorsal to somebody used to
mean an account, a magic link and an empty city. `demo/` bundles the app's own
pages over an in-memory backend: async server components are functions, and a
browser can call one and render what it returns. `demo/src/contract.ts` ties
every stand-in to the app's own signatures, so typecheck fails when a screen
needs something the demo does not have. Whoever changes a query updates the demo
in the same commit, and it stays the thing it claims to be. It is not deployed
by anything and holds nobody's data. Its few strings live in
`demo/src/words.ts`, which is rule 1 applied to the only words that are not the
app's.

**99. A thread longer than the phone.** Two faults that only show in a
conversation with some length to it, both found by using the demo. The newest
message was scrolled to exactly where the sticky composer covers it, so in a
long chat you could not see the last thing said. And the composer emptied itself
when a message had been delivered rather than when it was sent, which on a slow
connection erased the start of the next one.

**100. A build asks nobody for anything.** `next/font/google` fetches the
typefaces while building, and now and then Google answers with a link Next
cannot read: the build dies with `Cannot read properties of null`. Three CI runs
out of thirteen on 2026-12-24, and production builds the same way, so an urgent
fix could have failed to deploy for reasons of its own. The files are in
`assets/fonts` now, with their licences, and `next/font/local` serves them.

---

## Deployment notes

**The project.** `qplddusqtxmkljoyxdhd`, region **`eu-west-1` (Ireland)**, not
Frankfurt as the stack table says. Ireland is in the EEA, so the requirement
that actually matters — user data does not leave the EEA without a transfer
basis — holds. Recorded here rather than silently: `05-RGPD.md` names Frankfurt,
and anyone auditing this later should not have to wonder whether the difference
was noticed.

**Applied so far:** migrations `0001_init`, `0002_plan_lifecycle`, `0003_chat`,
`0004_palabra`, `0005_safety`, `0006_storage`, `0007_data_rights`,
`0008_fill_the_deck`, `0009_least_privilege`, `0010_photo_reads`,
`0011_push`, `0012_reliability_view`, `0013_seed_is_not_joinable`,
`0014_column_privileges`, `0015_resubmit_selfie` and `0016_push_delivered`, and
`supabase/seed.sql`.

**0017 went on by hand, on 2026-12-24,** run by the owner in the SQL editor as
one transaction that also recorded it in the migration history. It ended in nine
checks, reported back as all ok: the new `cancel_plan()` in place of the old one,
the three policies that stop a suspended account, the two triggers, `private` out
of the API's reach, and `anon` still able to call exactly two functions.

**0014–0016 went on by hand, on 2026-12-17.** The project had been paused, and
the three files were pasted into the SQL editor as one transaction once it was
restored. Afterwards, as `authenticated`, `profiles.is_admin` and
`is_suspended` were no longer updatable, `plan_participants` was not
updatable, `verifications` was not insertable, the three dropped policies were
gone and `submit_selfie()` and `touch_push_endpoints()` existed. The fixed
`03-remote-check.test.sql` then passed all nine steps on the live project, and
the security advisor showed no errors.

**The migration history and the files are numbered differently.**
`supabase_migrations.schema_migrations` records each migration under a
timestamp version (`20260903105057`) with the file stem as its name
(`0001_init`); the files are versioned `0001`…. The SQL editor writes no
history at all, so 0014–0016 were recorded by hand afterwards in the same
form, under versions `20261217122500`–`20261217122502`. Because the versions
never match, `pnpm db:push` cannot reconcile the two ("Remote migration
versions not found in local migrations directory"). Every migration so far has
gone on through the Supabase MCP tools or the SQL editor, and the next one
should too, recorded the same way.

**Moderators.** Nothing in the app grants the flag, on purpose:
`update profiles set is_admin = true where id = '…';` in the SQL editor, once.
`dorsal 1000` has it as of M7; before that `/admin` was a 404 for everybody and
nothing submitted to it could be read.

**Going live.** `docs/LAUNCH.md` is the checklist: what is done, what needs a
card or a phone or a lawyer, and what to re-run after a schema change.

**Realtime.** `messages` is added to the `supabase_realtime` publication by
0003, guarded so it is a no-op where that publication does not exist. Supabase
filters Realtime through the same RLS policies as a query, so a non-participant
is not subscribed to anything rather than being sent rows and asked not to look.
The audit's warning about Realtime on RLS-filtered tables at scale is real but
is a problem at thousands of concurrent sockets, not at launch.

**Verifying a deployment.** `supabase/test/03-remote-check.test.sql` is written
to run in the Supabase SQL editor as well as under `scripts/pgtest.sh`, so the
script is known to work before it is pasted anywhere. It is the only thing that
proves RLS is on in the place it matters — a local pass says nothing about the
remote project.

**The seed applies through any client.** It used to create a temporary table to
hold the week-offset, which does not survive a stateless SQL call; it now
defines and drops a function instead, so the same file works through psql, the
Supabase CLI and the management API.

**Auth redirect allow-list.** Every entry is a host Supabase will hand a live
session token to. `https://*.vercel.app/**` is therefore not an option, however
convenient it looks for preview deploys — it names every site on the domain.
Scope previews to the team slug or list production exactly.

**Notifications need three environment variables**, and do nothing without
them: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`
(a `mailto:` a push service can complain to). `pnpm push:keys` prints a pair.
The private key is a signing key: server-side environment only, never in a
`NEXT_PUBLIC_` variable. With none of them set the notifications panel does not
render and `sendPush()` returns without touching the network, so an environment
that has not been given keys behaves exactly as it did before push existed.

**Live at `https://dorsal-chi.vercel.app`,** root directory `dorsal`,
production branch `dorsal`, region `fra1`. Every push to `dorsal` deploys.
`ignoreCommand` in `vercel.json` skips any build whose commits don't touch
`dorsal/` (added 2026-12-21 when Borgio, a separate Vercel project, joined the
repository; until then Dorsal's project built preview deployments for every
Borgio commit). It compares with the last deployed commit when Vercel provides
it, otherwise the previous commit, and builds on any git error. It takes
effect on a branch once that branch contains it — on `dorsal` once it is
merged there.

**The domain is a liability before real sign-ups.** `*.vercel.app` subdomains
are blocked outright by some corporate networks and stripped by some email
security scanners, because they are commonly abused for phishing. That is a
plausible cause of "the magic link never arrived" and "the link won't open"
reports that has nothing to do with the redirect bug fixed in `0512af9`, and no
amount of application code can diagnose it from the inside. A custom domain —
set as the Vercel production domain, as the Supabase Site URL, and in the
redirect allow-list — is worth having before anyone is asked to sign up for
real.


---

## Decisions from wiring up the live project

**19. Every client call goes through `attempt()` (`lib/actions.ts`).** Server
actions and the auth client *reject* rather than returning an error when a
request never completes. Every call site sets a pending flag before the call
and clears it after, so a rejection left the button on "Mandando…" or
"Guardando…" for ever with nothing to act on — found by pointing the app at a
project it could not reach. One wrapper, not a try/catch repeated at eight call
sites, and `e2e/m0-sin-conexion.spec.ts` runs the whole suite against a
configured-but-unreachable project so it cannot come back.

**20. An unreachable project says so.** A request that never reached the server
is a connection problem, and "comprueba tu conexión" is more useful than "no
hemos podido mandarte el enlace" — one tells you what to do, the other tells you
nothing. supabase-js reports these with no HTTP status, which is how they are
told apart from a real rejection.

**21. Either key name works.** Supabase renamed anon keys to publishable keys
(`sb_publishable_…`), so `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is preferred and
`NEXT_PUBLIC_SUPABASE_ANON_KEY` still works. Both are safe in a browser; neither
is the service-role key, which this app never needs.

**22. Error, not-found and loading states now exist.** They were missing, which
was a straight failure against the definition of done at the top of this file.
Signed out, an unknown plan id and an unknown route both go to the door rather
than to a 404 — telling a stranger "this plan does not exist" would tell them by
elimination which ones do, and that is exactly what hiding `solo mujeres` plans
is for.
