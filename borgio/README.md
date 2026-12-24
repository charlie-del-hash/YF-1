# Borgio

An AI-powered financial operating system for Spain, built as an experimental
side project. Users get a **Financial Passport**: a structured profile where
every figure records its source, its date and how much to trust it. They also
get a team of **AI agents** that work through visible missions. Every
consequential step waits for the user's approval. The flagship mission is
**"Mortgage-ready in 90 days"**.

> Borgio is not a financial institution. It does not lend, does not give
> regulated investment advice and does not hold money. Every figure is a
> simulation or estimate produced by tested calculator functions. The LLM never
> produces numbers.

See `ROADMAP.md` for what is next, `PLAN.md` for the original milestones,
`DECISIONS.md` for the choices made along the way,
and `HANDOVER.md` for going live.

## Run it locally

Requirements: Node 20+, pnpm 10, Docker.

```sh
cd borgio
pnpm install
pnpm db:start        # local Supabase: Postgres, Auth, Storage, Realtime, Mailpit
pnpm db:reset        # apply migrations + load the demo template (seed.sql)
pnpm env:local       # write .env.local from the running stack
pnpm dev             # http://localhost:3000
```

Magic-link emails go to Mailpit at http://127.0.0.1:54324. Click **Probar la
demo** on the home page to explore with the fictional Lucía Martín profile
without signing up.

## Checks

```sh
pnpm typecheck       # tsc --noEmit
pnpm lint            # eslint, zero warnings
pnpm test            # vitest: calculators, agents, i18n, guards
pnpm test:sql        # RLS / privilege tests against the local database
pnpm test:integration # engine + Supabase store against the local database
pnpm build && pnpm test:e2e   # Playwright (incl. axe-core) against the local stack
```

CI (`.github/workflows/borgio-ci.yml` at the repo root) runs all of the above
whenever something under `borgio/` changes.

## Architecture

| Layer | Where | Notes |
|---|---|---|
| App | Next.js 16 App Router, TypeScript strict, Tailwind v4, shadcn/ui (radix) | Server Components by default; `proxy.ts` refreshes the session |
| Data | Supabase Postgres, RLS on every table | Migrations in `supabase/migrations`, tests in `supabase/tests` |
| Auth | Supabase Auth: magic link, Google (behind a flag), anonymous for the demo | `lib/auth.ts` is the data-access entry point |
| i18n | `lib/i18n/es.ts` (source) + `en.ts` (type-checked to match) | es-ES formatting, euros, Europe/Madrid |
| Passport | `lib/passport/` | field registry, Zod validation, completeness |
| Demo | `lib/demo/lucia.ts` → `supabase/seed.sql` (`pnpm db:seed:gen`) | copied per visitor by `start_demo()` |
| Calculators | `lib/calculators/` | every financial number; pure, tested, integer cents |
| Agents | `lib/agents/` (engine, missions, coordinator, phrasing) | missions are data; one step per tick; approvals gate effects |
| Persistence for agents | `lib/store/supabase.ts` (service role, user-scoped) · `lib/store/memory.ts` (tests) | |
| LLM | `lib/llm/` | optional; rephrase + classify only, number guard |
| Messaging | `lib/messaging/`, `app/api/whatsapp/webhook` | in-app simulator; WhatsApp webhook stub with signature check |

```
borgio/
  app/            routes: (public) landing/pricing/legal, (auth) login, app/* (signed in), api/*
  components/     ui/ (shadcn primitives), app-shell/, public/, …
  features/       server actions per feature
  lib/            domain logic: passport, calculators, agents, llm, i18n, supabase
  supabase/       config, migrations, seed, SQL tests, email templates
  e2e/            Playwright smoke tests
```

## Environment variables

Every variable is documented in `.env.example`, with where to get its value.
Only `NEXT_PUBLIC_*` values reach the browser. The Supabase secret key is
server-only.
