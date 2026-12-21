# Borgio — build plan (v1)

Experimental side project, living in `borgio/` of this repository. The brief is
the "master prompt": an AI-powered Financial Operating System for Spain, with a
Financial Passport, a visible AI agent workforce working in missions with
approval gates, and an ecosystem shown as honest Phase 2 previews.

**Environment decision:** local only at first. Everything was built and
verified against a local Supabase stack (Docker). Since 2026-12-21 Borgio is
also hosted (Vercel production from the `borgio` branch, Supabase in
Frankfurt); `HANDOVER.md` has the current setup and the remaining steps.

Each milestone ends with: `pnpm typecheck && pnpm lint && pnpm test &&
pnpm build`, the SQL tests (`pnpm test:sql`), the Playwright smoke tests
(`pnpm test:e2e`), a commit, and a push to `claude/…` and `borgio`.

| # | Milestone | Status |
|---|---|---|
| 1 | Foundation: Next.js + Tailwind + shadcn primitives, i18n (es/en), local Supabase, full schema with RLS + column/function grants + SQL tests, magic-link auth (Google behind a flag), app shell, demo mode (anonymous session + private copy of the Lucía template), waitlist API, CI | done |
| 2 | Onboarding (conversational, resumable) + Financial Passport (view/edit, completeness, provenance, documents upload, PDF summary, share-with-broker via approval) | done |
| 3 | Calculators (tested) + mortgage screen (sliders, Euribor) + "Mortgage-ready in 90 days" mission. Built before 2, because sharing the Passport needs the approval engine | done |
| 4 | Agent engine (ticks, gates, permissions, pause-all) + Mission Control (tracker, approvals inbox, feed, task board, missions, toggles, audit trail) | done |
| 5 | WhatsApp-style chat wired to missions, LLM provider + number guard, WhatsApp webhook stub with signature verification | done |
| 6 | Savings (recurring costs, goals, cut €200/month, €10k emergency fund) + Connected Apps / Investments / Insurance previews | done |
| 7 | Pricing, admin, legal drafts, data export, account deletion, English toggle complete | done |
| 8 | E2E coverage of the definition of done, accessibility pass, polish, `HANDOVER.md` | done |

Decisions that change the brief, or fill a gap in it, are recorded in
`DECISIONS.md`.
