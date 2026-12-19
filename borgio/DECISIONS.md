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
starts (there is no scheduler; pg_cron can take this over in the cloud).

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

**D6. Magic links use a token hash, not PKCE.** The email template links to
`/auth/confirm?token_hash=…`, so the link works in whichever browser opens it
(PKCE links only work in the browser that requested them, which is the most
common "the link didn't work" report). The templates are in
`supabase/templates/` and must be mirrored in the hosted project.

**D7. Waitlist writes go through one rate-limited route.** There is no policy
letting the API insert into `waitlist`; `/api/waitlist` validates, honeypots,
rate-limits and inserts with the service role. A duplicate email answers "ok",
so the form cannot be used to check who is on the list.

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
