# Decisions

Each entry is a choice the brief left open or a deviation from it, with the
reason. If a decision changes, edit it here in the same commit.

**D1. Local Supabase via Docker, pulled from Docker Hub.** The cloud projects
are not connected yet (the user chose "local only for now"). `pnpm db:start`
runs the full stack — Postgres, Auth, PostgREST, Storage, Realtime and Mailpit —
so sign-in, RLS, uploads and the activity feed are exercised for real, not
mocked. The script sets `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io` because the
environment this was built in could not reach the default registries' blob
hosts; it works the same anywhere.

**D2. Demo mode is a private copy per visitor, not a shared writable dataset.**
"Try the demo" signs the visitor in anonymously and `start_demo()` copies the
read-only Lucía Martín template (schema `demo`, unreachable from the API) into
rows that visitor owns, marked `is_demo`. Visitors can approve, reject, edit and
upload, and none of it can change what the next visitor sees. That keeps the
brief's intent ("read-only against seeded data", "fully separated from real
user data") while letting the demo show the whole product, approvals included.
Demo users older than 24 hours are deleted, files first, whenever a new demo
starts, and by the daily cron (D36). The
anonymous sign-in itself happens in the browser, so Supabase Auth's per-IP
limit applies to each visitor; done from the server, every demo visitor would
share the server's IP and the limit (30/hour by default) would cap the whole
demo.

**D3. Only the engine writes agent state.** `missions`, `mission_steps`,
`agent_tasks`, `approvals` and `audit_log` are read-only to users. They are
written server-side with the service role, always scoped to the verified
session user. Consequence: a user cannot forge or erase their own audit trail
through the API, which is what makes it worth showing.

**D4. Provenance cannot be self-certified.** A trigger refuses any change made
through the API that marks a passport field `document_verified` or
`bank_verified`, or edits a verified value without downgrading it to
`self_reported`. Otherwise a user could send a broker a summary claiming
"bank-verified" about numbers they typed.

**D5. Privileges are granted column by column.** An own-row policy says whose
row may be written, not which columns. Table privileges are revoked from the API
roles and granted back per column, so `update profiles set role = 'admin'` is
refused before RLS is even consulted. `EXECUTE` on functions is revoked from
`PUBLIC` (which `anon` inherits) and granted back on purpose. The SQL tests
assert all of this from the catalogue, not just by trying a few writes.

**D6. Magic links work with both email templates; the token-hash one is the
target.** `emailRedirectTo` points at `/auth/callback?next=…`. With Supabase's
default template the link carries a PKCE `?code=`, which `/auth/callback`
exchanges; that only works in the browser that asked for the link. With the
custom template in `supabase/templates/`, the link goes to
`/auth/confirm?token_hash=…`, which works in any browser and then skips the
callback hop. `/auth/callback` also accepts "no code, already signed in". The
hosted project can only use the custom template once custom SMTP is set up
(Supabase locks template editing until then). Both paths were tested against
the local Auth server; the old redirect straight to `next` sent
default-template users back to `/login`.

**D7. Waitlist writes go through one rate-limited route.** There is no policy
letting the API insert into `waitlist`; `/api/waitlist` validates, honeypots,
rate-limits and inserts with the service role. A duplicate email answers "ok",
so the form cannot be used to check who is on the list.

**D8. Money is integer cents; every financial number comes from `lib/calculators`.**
French amortisation, affordability, debt-to-income, the +2-point stress test,
fixed vs variable, purchase cash, readiness, the 90-day plan, spending cuts,
the emergency fund and investment projections are pure, tested functions. The
reference payments in the tests were checked independently to 50 digits. The
agents only ever display what these functions return.

**D9. Missions are data; the engine is generic and advances one step per
tick.** All of a mission's steps are created up front so the plan is visible
from the first second. Before each step the engine checks the pause-all switch
and the agent's permission. A step is claimed atomically (`pending → running`)
so two open tabs can never run it twice. Approval steps stop the mission until
the user decides. The open screen drives ticks about once a second, which is
also what makes the work visible. Missions left half-way are finished by the
daily cron (D40); a more frequent one needs Vercel Pro or pg_cron.

**D10. Approvals never move money and the agents never cancel anything.**
Approving spending cuts marks the bills "to cancel" and creates to-dos for the
user; approving a savings plan saves a goal; approving the 90-day plan creates
tasks; approving "share with a broker" records consent and sends nothing,
because there are no broker partners in v1. Effects are applied by the step
*after* the approval, as an agent action, so they are audited like any other.

**D11. The emergency fund is kept out of the deposit.** Affordability uses
liquid savings minus what the emergency-fund goal already holds, and says so
on screen. The emergency-fund mission plans the fund to start after the home
deposit goal, rather than pretending the same euro can fill both.

**D13. Spanish mortgage assumptions are defaults, not facts.** Max LTV 80%,
35% comfortable / 40% maximum debt-to-income, purchase costs by region (D41),
stress +2 points,
Euribor 12M 2.25% + 0.75% spread, fixed 2.9%, loan repaid by 75. They live in
`lib/calculators/assumptions.ts`, are editable in the simulator, are labelled
"Supuesto" wherever they are used, and must be checked before launch.

**D14. The proof-of-value tracker is derived, not counted.** "Found" is what
the Savings agent identified, "approved" what the user said yes to,
"confirmed" what the user has marked as actually cancelled; steps and hours
come from completed mission steps (hours are a labelled per-step estimate).
Nothing increments a counter that could drift from what happened.

**D15. The activity feed listens to the audit log over Realtime.** Realtime
applies RLS, so a user only ever receives their own rows. The open screen also
refreshes after each tick, so the feed works without Realtime too.

**D19. "Document-verified" means the user confirmed the value against an
attached document of the matching type.** There is no OCR or extraction in v1.
The confirmation dialog says exactly that, the server checks the document
belongs to the user and is the right type (payslip for income, bank statement
for savings, vida laboral for tenure, contract for employment), and the write
goes through the service role because the provenance trigger (D4) refuses it
from the API. Deleting the document downgrades the field back to
self-reported. Automatic extraction (with the LLM proposing, never deciding)
is Phase 2.

**D20. Onboarding asks only what the agents use.** Twelve questions, each
mapped to one Passport field, with conditional steps (no tenure question for
students, no target price for people not buying). Income, savings, essential
spending and debt payments are required because no mortgage verdict is
possible without them; everything else can be skipped. Each answer is saved
immediately and progress is a step index on the profile.

**D7. The LLM can never introduce a number.** Claude (model from
`BORGIO_LLM_MODEL`, default `claude-opus-5-5`, low effort, server-side refusal
fallback on) is used for exactly two things, and only when
`ANTHROPIC_API_KEY` is set: rephrasing a mission's scripted result so it
reads naturally, and classifying a chat message the deterministic rules did
not recognise. Every rephrasing passes `lib/llm/guard.ts`: any number in the
output that is not in the scripted text or the calculator's facts — invented,
rounded or recalculated — and the scripted text is used instead. An amount
the classifier extracts is kept only if the user literally typed it.
Kick-off and approval messages are never rephrased. Without a key, every
message is the scripted text, in Spanish or English. Sending figures to
Anthropic makes it a data processor: the privacy policy says so.

**D9. One Coordinator, many channels.** `respond()` routes a message to a
mission or a direct answer and stores replies as chat messages; it doesn't
know which transport the person used. The in-app chat is the WhatsApp
simulator. `/api/whatsapp/webhook` implements Meta's verify-token handshake
and checks `X-Hub-Signature-256` (HMAC-SHA256, constant-time) on the raw body
before parsing, then acknowledges and processes nothing: no phone number is
linked to a Borgio account in v1. Phase 2 is a phone-linking flow and the
Cloud API `send` in `lib/messaging/channel.ts`; no agent code changes.

**D21. Thousands are always grouped.** `es-ES` writes four-digit numbers
without a separator ("1500 €"), which is RAE style but looks inconsistent
next to "66.000 €" on the same card. Money and counts always group.

**D22. Phase 2 surfaces are honest previews.** Connected Apps shows, per
app, what data would flow and what the agent would do with it, with an "I'm
interested" switch stored as `preview_enabled`; there is no OAuth, and every
card says "not connected". The investment simulator is education only: a
constant assumed return (labelled, with "past returns don't guarantee
future ones"), no product names, no personalised recommendation, and a
pointer to CNMV-authorised entities. Insurance shows coverage gaps derived
from the Passport, and the marketplace cards are labelled "example partner
offer, not a real offer" with the commission-transparency text up front.

**D23. Confirmed savings come from the user.** Approving cuts marks bills
"to cancel" and creates to-dos; only when the user presses "I've cancelled
it" does the bill become cancelled, its to-do close, and its amount count as
confirmed in the tracker.

**D11. Consent without a pointless banner.** Borgio sets only essential
cookies (the Supabase session and the language preference). The consent
component exists and the analytics loader contract is written down
(`readConsent() === "all"` before loading anything), but the banner renders
only once an optional category is configured (`NEXT_PUBLIC_ANALYTICS_PROVIDER`),
and then rejecting is one tap, exactly like accepting.

**D24. Legal pages are drafts that describe what the code does.** Privacy,
terms, cookies and the not-advice notice name the real processors (Supabase,
Vercel, and Anthropic only when AI wording is enabled), the real retention
(account lifetime; demo data 24 h) and the real self-service rights (export
and erasure in Settings). Operator identity, regions, transfer safeguards and
the liability clause are visible `[PLACEHOLDERS]`, never invented. A Spanish
lawyer must review them before launch.

**D25. Erasure erases; export exports.** Deleting an account removes the
user's storage folder, then the auth user, which cascades to every table;
verified row by row against the database. Export is every table the user can
read, through their own session, as JSON. `/admin` returns 404 for anyone
without the admin role, which is set only by SQL; it reads through the
admin's session (RLS `is_admin()`), plus the service role for emails.

**D26. End-to-end tests run against the real local stack.** Playwright drives
a production build talking to local Supabase: magic links are read from
Mailpit, deletion is checked from outside the app with the service role, and
axe-core scans every screen for serious WCAG 2.1 AA violations. Each test
presents its own `X-Forwarded-For`, so the app's per-IP limits treat tests as
separate visitors without any test-only switch in production code. Local Auth
rate limits are raised in `config.jsonc` for the suite; hosted values stay
conservative.

**D27. Demo sessions can't upload documents.** Anonymous users keep full
access to their own demo rows (that's the demo), but migration
`20261221000004` adds an `is_anonymous` check to the two insert policies for
documents (the `documents` table and `storage.objects`), and the server action
refuses them too. Uploads are the one place a throwaway session could store
real bytes, and they invite people to put real payslips into an account that
is deleted after 24 hours. The demo's sample payslip is written by the server
with the service role. Demo users see why, with a link to create an account.
The advisor's "Anonymous Sign-Ins Allowed" warnings on the other tables are
expected for the same reason.

**D28. CAPTCHA is Cloudflare Turnstile, off until a site key is set.** When
`NEXT_PUBLIC_TURNSTILE_SITE_KEY` is set, the sign-in form and the demo button
fetch a single-use token at the moment of the click (invisible unless
Cloudflare needs an interaction) and pass it as `captchaToken`; Supabase
verifies it with the secret key. Deploy with the site key first, then enable
CAPTCHA in Supabase: the other order breaks every sign-in. Not testable from
this environment (the Turnstile script and Supabase's verification both need
Cloudflare); check it on the deployment. The privacy and cookies pages name
Cloudflare for when it's on.

**D29. Each Vercel project only builds when its own folder changed.** Borgio
and Dorsal are separate Vercel projects linked to the same repository, so
without a filter every push builds both. `ignoreCommand` in each app's
`vercel.json` runs `git diff --quiet "${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}" HEAD
-- .` in the app's folder: it compares with the last deployed commit when
Vercel provides it, so a push of several commits isn't judged by its last
one alone, and falls back to the previous commit. No change: exit 0 and the
build is skipped. A change, or any git error (`|| exit 1`): it builds. It
applies to every commit that contains the setting, on any branch; the
dashboard's Ignored Build Step is overridden.

**D30. Reads for a user's own screens filter by owner, not just by RLS.** RLS
lets `is_admin()` read every row, which `/admin` needs. But Mission Control,
the chat, the Passport, Savings, the audit trail and the data export read
through the user's own session, so before this an admin saw every user's
rows there, demo visitors included, and exported them too. Every such read
now also filters by `user_id`, through `ownData()` in `lib/auth.ts`, and
actions that look a row up by id check its owner. Only `app/admin` reads
across users. Writes were never affected: write policies are owner-only, and
the engine store checks the owner. An end-to-end test makes an account admin
next to a demo visitor and checks its screens and export. A later migration
could also drop `or is_admin()` from the user tables' read policies, with
`/admin` reading through the service role after `requireAdmin()`, so the
database enforces it as well.

**D31. The data export pages through every table, and fails rather than
returning a partial file.** A hosted Supabase project returns at most 1,000
rows per request, so one request per table could cut an active user's audit
trail or chat short. The export asks page by page until a page comes back
empty, which works whatever the cap is, and answers 503 if any request fails.

**D33. A failed sign-in link says why, and "Confirm email" stays off.**
Until SMTP is set up, production sends Supabase's default email, whose link
goes through `/auth/v1/verify` to `/auth/callback?code=…`. Reproduced against
the local Auth server with production's settings (2026-12-21), it fails in
three ways, which all used to show "expired or used":
- **Opened in another browser** (a private window, another browser, the
  phone): the PKCE verifier is in the asking browser's cookies, so the code
  can't be exchanged (`pkce_code_verifier_not_found`). It now says to open the
  link in the browser that asked for it (`/login?error=link_browser`).
- **A new account's first link opened late**: with "Confirm email" on, that
  link is a sign-up confirmation, and after 5½ minutes Supabase confirmed the
  email but refused the exchange (`flow_state_expired`). It now says the email
  is confirmed and to ask again (`link_late`). A sign-in link for an existing
  account still worked after 5½ minutes, and so did a new account's first link
  with "Confirm email" off, as in the local config. Borgio only has passwordless
  sign-in, where opening the link is what proves the address, so "Confirm
  email" stays off (HANDOVER step 1.5).
- **An older link, after asking for another**: Supabase rejects it
  ("Email link is invalid or has expired"); the message says to use the
  latest one.

A link opened again in the browser that already signed in carries on to
`next`. The callback logs why a link failed (never the code). The custom
token-hash template (D6) avoids the first two cases altogether.

**D45. A typical month comes from the same statement, and what isn't known is asked.**
After the bills, the same file can give net income, essential and variable
spending for the Passport. It uses whole months only, at least two. These
figures go into the mortgage calculation, so when the statement doesn't settle
something, the screen says so instead of picking a number.

- *Pay is what's paid now, not an average* (`income.ts`). Each payer has a usual
  payday, so a payslip belongs to its month even if it comes a day early or
  late. If pay has stopped there's no figure; if the last months are different
  from all the earlier ones, it's the new one, unticked, with the month it
  changed. A month of sick pay or unpaid leave isn't a change. One month with
  more is extra pay, and the screen offers to add it shared over 12 months, as
  the Passport asks. A whole year is averaged. Two months that differ can't
  settle it, so nothing is ticked.
- *Bills count for what they cost a month* (`spending.ts`), not for how many
  fell in those months, and as the user left them when saving: amount, type and
  whether they're essential. Bills that have stopped are named under "No
  contamos".
- *Never guessed.* Bizum, cash, the credit card's total and places not in
  `places.ts` are shown in groups, and each repeated transfer on its own (one
  can be the rent and another money for the family). The user says whether each
  is essential, variable or not to be counted, and until then there's no
  spending figure, not even a partial one. A zero is never offered: it would
  replace a real figure.
- *Money back only cancels what was bought.* It has to be from the same shop,
  later, and for no more than was spent there. Other money that comes in most
  months can be added as income; what came once (a car sold, a tax refund) is
  only mentioned, never turned into a monthly figure.
- *Nothing counts twice.* Loans are already in the Passport's debts, and the
  screen says so if the debts there are lower. Transfers between own accounts
  aren't spending. For the credit card's total, the question explains when not
  to count it.
- *One set of rules.* `kinds.ts` says what each movement is, for the bills and
  for the month, so they can't disagree.
- *Where it errs, it errs low.* A rise of less than 15% still gives the old pay,
  and pay that swings a lot gives the middle month. Two people paid at opposite
  ends of the month, when the bank writes only "NOMINA" for both, can come out
  as one of them, unticked.
- *Self-reported.* The figures go through `updatePassportField`, so they're
  "Declarado por ti". A verified income starts unticked, because changing it
  loses the verification.

**D44. A bank statement is read on the user's device, and only confirmed bills are saved.**
"Buscar en mi extracto" (Savings) reads the file in the browser, shows the
bills it found, and saves the ones the user ticks. The file, its transactions
and any message about it never go to the server, the error log or the AI, and
nothing is kept on the device. An end-to-end test checks that between choosing
the file and saving there isn't a single request that could carry it, and that
saving sends the ticked bills and nothing else. So demo visitors can use it
too: D27's ban is about storing real files.

- *Any bank, not a list of banks.* `lib/statements/` recognises a file by its
  first bytes and finds the table by its headings (date, description, amount).
  It reads CSV, `.xlsx`, web pages saved as `.xls`, and Norma 43. The old
  binary `.xls` and PDFs get an explanation of what to download instead.
- *No new dependency.* An `.xlsx` is a zip of XML: the browser unpacks it
  (`DecompressionStream`) and a small scanner reads it. The npm version of
  SheetJS has unfixed vulnerabilities, and the main alternative had 20 releases
  in 60 days. What a file unpacks to is limited while it's unpacked, whatever
  size it claims, so a zip bomb stops early.
- *Plain rules, no AI* (`recurring.ts`). A bill comes from one company at a
  steady pace: every one, two, three, six or twelve months. What we don't know
  must charge the same three times; a company we do know, twice. Shops people
  buy from now and then (Renfe, PayPal) need more than that. Bills that have
  stopped are left out, and so is the credit card's monthly total.
- *A proposal, never a fact.* Transfers, things seen once and anything unclear
  come unticked. Each bill already on the list hides only one, the closest in
  money, so another service at the same price still shows up. If the list has a
  bill of the same kind for other money, it asks whether it's the same one. Nothing is marked as verified: a
  file can be edited.
- *People have no name here.* A list of first names is never complete, so
  nothing is shown that isn't known to be a company's: a company on our list,
  the words before "SL" or "SA", or just the word that says what it is
  ("Garaje", "Colegio"), without what comes around it. Anything else is shown as
  what it is ("Transferencia que se repite"), unticked, for the user to name. So
  are unions, parties and churches, which say something about someone. What can
  still get through is someone whose first name isn't on our list, in two
  places: a shop paid by card (unticked), and the registered name of an "SL".
- *Not every file is an account.* A card's own statement, where purchases are
  positive, is recognised and explained instead of being read as income.

`test/statements/` has the same made-up six months in every format, made by
`scripts/make-statement-fixtures.py` with openpyxl and LibreOffice. No real
statement has been tried yet: the column names come from what other people have
published about their banks.

**D43. A cut counts once, and nobody is told to drop their insurance.**
Approved cuts are added to the monthly surplus, which comes from the spending
in the Passport. `lib/savings/approved-cuts.ts` works out how much, from the
to-do each approved cut leaves:

- A cut stops being added once it's done and the spending figure it lowers has
  changed since, or is from a later day: by then it's in the figure. Closing
  the to-do keeps the figure of that moment, so a change on the same day counts.
- Approved in two searches while it was still to do, a bill counts once. A
  further cut to a bill that had already gone down adds up.
- There's one limit on variable spending at a time, and it isn't proposed again
  while it's running.
- With no spending figure the surplus takes it as 0 €, so a cut adds nothing.
- An old proposal is checked again when it's approved: only what can still be
  cut becomes a to-do, for what it saves with today's bills and never for more
  than was approved. To-dos are created before the bills are marked, with ids
  that don't change, so a step that fails half-way loses and repeats nothing.

One case is still counted twice, because nothing in the data tells it apart:
lowering the spending figure first, and marking the cut as done afterwards or
never.

Bills people can't simply cancel start as essential however they're added, and
insurance is never proposed for dropping, whatever it's marked as.

**D42. Each screen puts the question next to its data, and folds the rest.**
Savings asks "¿Dónde puedo recortar?" above the bills and "¿Cuánto tardo en
reunir mi fondo de emergencia?" under the goals, instead of in a card below both. It shows
the bills that need the user, then the dearest that could go, five in all; the
rest are one tap away. Connected apps is one list, and each agent's
permissions are one line until opened (already open when one is off, since
that may be what's holding up a mission). Nothing was removed.

- *"Nothing" is an answer.* Someone with no bills and 0 € of variable spending
  isn't asked again, by home or by the plan's Savings agent.
- *A switch shows what's in force.* A permission's position comes from the
  server, plus the change being saved right now. It can't stay in a position
  that was never stored.
- *Bills people can't just cancel start as essential.* Transport, insurance
  and supplies added from the usual bills are never proposed for cancelling.
- *Interested isn't connected.* The screen is called "Conectar apps", and each
  switch says "Me interesa" in full.
- *One request at the end of the plan.* When the final check is due it asks
  for the savings figure, and the last savings check leaves it to it.
- *No internal words on screen:* calculators by what they work out, no
  "phase 2", "PSD2", "marketplace" or "Mission Control". The pricing page
  keeps its text, because changing it is the owner's decision.

**D41. Purchase costs follow the region, at its general rate.** A flat 10%
was wrong almost everywhere: the transfer tax (ITP) on a resale home goes from
3% in Ceuta to 10% and more in Cataluña. `lib/calculators/purchase-costs.ts`
has each region's scale with its law and source (the Ministry of Finance's
yearly report; the Tax Agency, the Basque provinces and Navarre for theirs).
Notary, registry, agency and valuation are a separate figure, and our own
estimate: 1% of the price, at least 1.500 €.
The region comes from the Passport, taking it that people buy where they live;
the simulator can change it, or take the user's own percentage. Without a
region it's still 10%. Every answer about cash says which of the two it counts.
Reduced rates are mentioned and never applied: whether someone qualifies
depends on things Borgio doesn't know, and a figure that's too low could leave
them short at the notary. New homes pay other taxes and aren't covered.
Rates change with each year's laws: check the table every January.

**D40. Agents do their part of the plan, with nobody watching.**
The agents' tasks used to wait forever. Now each one runs in its week through
the same calculators as the missions (`lib/plan/agent-tasks.ts`), and leaves a
result the plan shows. Two things start the work: opening a screen that shows
the plan, and the daily cron, which also finishes missions left half-way for
more than 10 minutes. The rules are the missions' own: pause-all, each agent's
permissions, the activity log, and nothing twice. Every write is conditional on
the task being as it was read, so two runs at once can't both do it.
An agent that lacks something says what (today's savings, spending, data, a
permission) and tries again on the next visit; it writes that down once, not
every time. A savings figure older than 14 days is never used to say how
someone is doing, nor for the final check; a newer one is compared with what an
even pace would give by its own date. The final check never says someone can
apply while something blocks them, such as having no job or recent late payments.
Results are stored as data and worded when shown, so they follow the viewer's
language. The only task that opens something is the search for cuts: it starts
the "Recortar gastos" mission, which asks for its own approval, unless there's
one open already.
From week 2 the Coordinator posts one check-in a week in the in-app chat.
Nothing leaves the app. The message's id is a hash of the plan and the week,
so the database refuses a second one. "¿Qué hago ahora?" and "¿cómo voy?" are
answered with the same next step and the same plan the screens show.

**D39. The 90-day plan runs on real dates.**
Approving the plan used to be the end of it: tasks were text, and nothing
advanced. Now every task, the user's included, is a row in `agent_tasks` with
its owner and week in `params` (no migration). `lib/plan/state.ts` works out
the rest from the approval date, in calendar days in Madrid: the current week,
what's late, and what's done. Nothing stores "week 3", so nothing can drift.
Uploads and "complete your data" follow the documents and the Passport, and
can't be ticked by hand; the user ticks the rest, and can undo it. A newer
approved plan replaces the older one. Plans approved before this change have
no user tasks and keep the static view.
The plan never asks for more than people have. The transfer is capped at what
is left each month, and the savings checks follow it, not the gap. When the
gap can't close in 90 days even with cuts, the plan says so and suggests a
lower price in week 1 (never below 20.000 €: that isn't a home). When their
spending isn't known, it asks for it instead of assuming zero. Any task can be
skipped: it then neither counts nor comes back, so nobody has to claim they
did something to move on.

**D38. Onboarding ends with a review, and the Passport shows what's there.**
A wrong figure typed in onboarding (5.000 € of savings instead of 25.000)
went unnoticed for a day, and every calculation started from it. After the
last question, onboarding now lists every answer as Borgio understood it, with
a way to change each one, and only the button there opens the app.
`lib/passport/doubts.ts` asks about answers that don't fit together (spending
above income, a yearly salary as monthly, "25" for 25.000, more months in the
job than a working life, a home for 2.000 €). It asks once, beside the answer,
and never blocks or corrects. The Passport puts what the mortgage still needs
first, then the documents, then the data there is. Empty optional fields are
folded away, and edit buttons say "Editar" instead of showing only a pencil.
A field that doesn't apply to someone (months in the job, without a job;
`appliesTo`) is never missing, and someone who isn't buying isn't told what
their mortgage needs. Skipping the name leaves it empty, not the start of
the email address that signing up fills in.

**D37. Home shows one next step first, and nothing empty.** Home used to open
with the kill switch and four zeros, and a new user's first useful button sat
under the tab bar. `lib/next-step.ts` now picks a single thing to do, in this
order: an approval, a mission stopped by a permission, data a calculation
can't run without, a mission in progress, the 90-day plan, a missing document,
to-dos from approved cuts, spending data or spending cuts, nothing pending. If
agents are paused and the next step needs them, it's "resume". Data someone
declined in onboarding (age, region, tenure) isn't asked for again there. The
plan comes before the documents, because the plan is what says which documents
matter. Each approval appears once, with what it would do: the cuts, or the
verdict and the gap, and the whole plan one tap away (`lib/missions/preview.ts`
reads it from the finished steps, since a result is only stored at the end).
Agent permissions moved to Settings, one tap away. The pause switch stays on
home, one line tall. The board lists only the to-dos from approved cuts;
agents' own steps are in the mission card, and a plan's tasks will be in the
plan. A bill to renegotiate isn't a bill to cancel: people say what they pay
now, and only the difference counts as confirmed savings.
`scripts/ux-audit.mjs` measures every screen, so changes can be compared
(ROADMAP.md).

**D36. A daily cron does the housekeeping; server errors are kept on
/admin.** Vercel Cron calls `/api/cron/daily` at 04:23 UTC (`vercel.json`;
Hobby allows one run a day, at some point within that hour) with
`Authorization: Bearer $CRON_SECRET`, compared in constant time. Without the
secret the route answers 503 and does nothing. First the agents do what's due
(D40, up to 25 seconds). Then it deletes demo visitors older than a day (in
batches, all within 40 seconds, stopping at the first failure so nothing is
retried in a loop), and runs `ops_sweep()`. Querying the database
daily also keeps the free Supabase project from pausing. Errors go to
`ops.app_errors` from three places: `instrumentation.ts`'s `onRequestError`
(anything uncaught in rendering, route handlers and server actions), the
catch blocks that used to swallow errors behind a "failed" message (chat,
missions, account deletion, export, waitlist, the demo's sample payslip), and
failed sign-in links. Each is stored at most once a minute per server
instance, and never with the query string. `/admin` lists the latest 20.

**D35. Shared rate limits and an error log live in a private `ops` schema.**
Migration `20261221000005_ops.sql` adds `ops.rate_limits` (one fixed window
per key, counted atomically in `rate_limit_hit`, so a limit holds across
every server instance) and `ops.app_errors` (server errors for `/admin`,
because Vercel's Hobby plan keeps logs for an hour; paths are stored without
their query string, since sign-in links carry codes there). The Data API
doesn't expose `ops`, the API roles can't use it, and only `service_role` may
execute its functions, as the SQL tests check. `ops_sweep()` clears expired
counters and errors older than 30 days, for a daily cron. The code that uses
them comes separately and falls back to in-memory counting until the
migration is applied.

**D34. Payment and fixed-vs-variable questions get a direct answer, not a
mission.** "¿Cuánto pagaría al mes por una hipoteca de 200.000 €?" or "¿fijo o
variable?" is a calculator lookup, not work for the agents. The Mortgage agent
answers in the chat with the fixed, variable and stressed payments, over the
default term capped by the maximum age. The amount is the loan, unless it sits
next to a home word ("un piso de 250.000"); then it's a price, and the loan is
80% of it. With no amount, it uses the Passport's target price, or asks for
one. Nothing changes, so there's no mission, approval or audit entry. The
chat rules were also widened for everyday phrasings ("¿cuánta hipoteca me
darían?", "quiero ahorrar 300 euros al mes", "gracias"), with tests. Onboarding
money answers accept one amount inside a short sentence ("unos 25.000").

**D32. Post-response work uses `after()`.** On Vercel a function can be
frozen once the response is sent, so a promise left running (the stale-demo
clean-up when a demo starts) might never finish. `after()` from `next/server`
keeps it alive. It is still best-effort; a daily cron is the durable version.

**D12. Rate limiting is in memory, behind an interface.** On a serverless host
each instance counts separately, so it slows abuse rather than stopping it.
`lib/rate-limit.ts` has a `RateLimitStore` interface; swap in Upstash or a
Postgres table before real launch without touching callers.

**D16. Next.js Cache Components is off.** The template enables it, but every
Borgio screen is per-user and changes after each agent step. A prerendered
static shell buys nothing here and would put a Suspense boundary around every
session read. The next major version makes it the default; migrating means
wrapping data-loading components in Suspense, which the loading states already
anticipate.

**D17. shadcn/ui components are written by hand.** The shadcn CLI fetches from
a registry this environment cannot reach. The components in `components/ui/`
follow the shadcn new-york source on top of `radix-ui`, and `components.json`
is present so the CLI works on a normal machine.

**D18. Telemetry is off.** Next.js and Supabase CLI telemetry are disabled
(`next telemetry disable`, `supabase telemetry disable`); no analytics SDK is
installed. See D-consent once the cookies page exists.
