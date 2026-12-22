# Borgio — handover

The first working version of Borgio is built, verified against a local
Supabase stack, and live at https://borgio-beta.vercel.app. The production
smoke test has passed except account deletion, which is still to try
(results under section 3). The section on going live lists the exact steps,
including the ones still to do.

## Current setup

What exists in the hosted accounts, as of 2026-12-21. No secrets here: keys
live only in Vercel's environment settings.

| | |
|---|---|
| **Production URL** | https://borgio-beta.vercel.app (`borgio.vercel.app` was taken) |
| **Supabase** | project `pohuxjoeykolhweuxjvc`, Frankfurt (eu-central-1), org Dorsal, free plan |
| Schema | migrations `20261219000001`–`20261219000003`, `supabase/seed.sql` and `20261221000004`, applied through the SQL Editor (so there's no CLI migration history; see step 1.3). `20261221000005` (shared rate limits, error log; D35) applied the same way on 2026-12-21 |
| Auth | anonymous sign-ins **on**; "Confirm email" **off** (since 2026-12-21, step 1.5); one admin account (step 3.6); CAPTCHA **off** (waits for the Turnstile key, step 1.6); email templates at Supabase's defaults and SMTP **not set up yet** (steps 1.7–1.8); Site URL and the one redirect URL, `https://borgio-beta.vercel.app/**`, are set |
| **Vercel** | project `borgio` in team "HMS Affinity's projects" (Hobby plan), from `charlie-del-hash/YF-1`, Root Directory `borgio`, Production Branch `borgio`, region `fra1` (from `vercel.json`) |
| Environment | `NEXT_PUBLIC_SUPABASE_URL` (Production, Preview), `NEXT_PUBLIC_SITE_URL`, the Supabase keys and `BORGIO_RATE_LIMIT_SALT` (Production) are set. `CRON_SECRET` (Production) is set (2026-12-21) |
| Decided for now (2026-12-21) | no `ANTHROPIC_API_KEY`, so every message uses the scripted wording; the domain stays `borgio-beta.vercel.app`; Vercel stays on Hobby until Borgio is ready to launch, then moves to Pro |
| Not used | Vercel's Supabase marketplace integration, and its one-project-for-the-whole-repo import. Borgio, Dorsal and the SITREP site stay separate. |

## What was built

| Area | What works |
|---|---|
| Auth & onboarding | Magic-link sign-in (works in any browser), Google behind a flag, a conversational onboarding that builds the Passport and resumes where you left off, one-click **demo mode** with the fictional Lucía Martín |
| Financial Passport | 27 fields in 10 sections, each with source, date and confidence; completeness score; editing; document upload to private storage; "verify with document"; PDF summary; share-with-broker behind an approval |
| Mortgage | Tested calculators (payment, affordability, debt ratio, +2-point stress test, fixed vs variable on an editable Euribor, total cost, deposit and purchase costs); live simulator; **Mortgage-ready in 90 days** with a week-by-week plan from the user's actual gaps |
| Agent engine & Mission Control | Missions as visible steps with evidence; one step per tick; approval gates; per-agent permissions; a pause-all switch that really stops work; approvals inbox; live activity feed; task board; proof-of-value tracker; tamper-proof audit trail |
| Chat | WhatsApp-style chat with the Coordinator; the required prompts in Spanish and English; mission and approval cards inline |
| Savings & previews | Recurring costs, typed in or found in a bank statement read on the device (D44), goals, "Cut €200/month", "€10,000 emergency fund"; honest previews for Connected Apps, Investing (education-only simulator) and Insurance/Marketplace |
| Business & compliance | Pricing hypothesis page, rate-limited waitlist, role-gated admin, legal drafts, JSON export, account deletion that really deletes, Spanish-first UI with English |

## Evidence

All run in this environment on the final commit:

- `pnpm test`: **343 unit tests** pass: calculators (reference payments checked independently to 50 digits), the engine (approvals, rejection, pause, permissions, concurrent ticks), intents and the Coordinator's direct answers, the LLM number guard, the money parser, i18n parity, the webhook signature check.
- `pnpm test:integration`: **5** tests run real missions through the Supabase store; parallel approvals resolve exactly once, and an approved cut counts for what it saves.
- `pnpm test:sql`: the RLS suite passes as user A, user B, an admin, anon and a demo visitor. It checks reads, writes, column grants, the provenance trigger, the append-only audit log, the function privileges and the storage folder rule.
- `pnpm test:e2e`: **38 Playwright tests** pass against a production build and the local stack. They cover:
  - a link built like Supabase's default email, opened in another browser (it says so), then twice in the browser that asked (signed in both times);
  - a magic-link sign-up through the local inbox, onboarding, the Passport score, upload, verification and the PDF;
  - "¿Puedo comprar una casa de 220.000 €?", answered with €59,400 needed, €1,500 short and €732.56/month;
  - approving and rejecting, with the audit trail checked;
  - pause-all stopping a mission;
  - data export, then account deletion checked from outside the app;
  - an admin's own screens and export showing only the admin's data, with a demo visitor's data in the database and more audit rows than one Supabase response holds (D30, D31);
  - demo sessions getting no upload controls;
  - every page at phone width (one `<h1>`, no console errors, no sideways scroll), the admin 404, and axe-core finding no serious WCAG 2.1 AA violations.
- **GitHub Actions** (`Borgio CI`) runs all of the above on every push that touches `borgio/`.

## What is real and what is simulated

| Real in v1 | Simulated or Phase 2 |
|---|---|
| Accounts, Passport, documents (not in the demo), missions, approvals, audit log, export, deletion | **WhatsApp**: the chat runs in-app; the webhook verifies signatures and processes nothing (no phone linking yet) |
| Every calculation | **Bank data**: no PSD2 connection; "bank-verified" appears only in the demo |
| Approvals turning into to-dos and goals | **Brokers, insurers, partners**: "share with a broker" records consent and sends nothing; marketplace cards are labelled examples |
| Claude rephrasing and classification, if `ANTHROPIC_API_KEY` is set | **Payments**: none; pricing is a labelled hypothesis |
| | **Document checking**: "verified" means the user confirmed the value against the attached document; there's no OCR |
| | **Background work**: missions and the plan's tasks advance while the app is open, and once a day without it |

## Going live (about an hour)

### 1. Supabase

1. supabase.com → New project. Pick **Frankfurt (eu-central-1)** and save the database password. When creating it:
   - keep the **Data API** on;
   - keep **"Grant API access to new tables automatically"** ON. The service role (the agent engine and housekeeping) relies on those default grants, and the migrations revoke what the API roles shouldn't have;
   - **"Enable RLS on new tables automatically"** can stay off: every migration turns RLS on itself.
2. Project Settings → API Keys. Copy the **Project URL**, the **Publishable key** and the **Secret key**.
3. Apply the schema. A direct database connection works from your own machine:
   ```sh
   pnpm exec supabase link --project-ref <your-project-ref>
   pnpm exec supabase db push
   psql "<connection string from Project Settings → Database>" -f supabase/seed.sql
   ```
   Or paste each file of `supabase/migrations/`, in order, and then `supabase/seed.sql`, into the SQL Editor. If you used the SQL Editor (as for the current project) and later switch to the CLI, first mark those migrations as applied: `supabase migration repair --status applied 20261219000001 20261219000002 20261219000003 20261221000004 20261221000005`.

   The demo profile lives in the database (`demo.template`): when `lib/demo/lucia.ts` changes, run the new `supabase/seed.sql` right after the deploy. It adds a version and leaves the old one.
4. Authentication → URL Configuration:
   - **Site URL** = your production URL.
   - **Redirect URLs** = `https://<your-domain>/**`. For previews, list your own Vercel team's URLs, never `https://*.vercel.app/**`, which would cover every site on the domain.
5. Authentication → Sign In / Providers: turn **Anonymous sign-ins** on (the demo needs it), and turn **Confirm email** off. Borgio's sign-in is passwordless, so opening the link already proves the address. With it on, a new account's first link is a sign-up confirmation that stops working a few minutes after it was requested (DECISIONS.md D33), which Supabase's slow built-in sender easily exceeds.
6. **CAPTCHA** (Cloudflare Turnstile), in this order (DECISIONS.md D28):
   1. create a Turnstile widget at dash.cloudflare.com and set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in Vercel;
   2. deploy, and check that sign-in and the demo still work;
   3. only then turn CAPTCHA on in Supabase (Authentication → Attack Protection) with the Turnstile **secret** key.
   Done the other way round, every sign-in fails.
7. Authentication → Emails → **SMTP**: set up a real provider. Supabase's built-in sender is for testing: very few emails per hour and, as far as we know, only to your organisation's own team addresses.
8. **Email templates**, once SMTP is on (Supabase locks them until then): paste `supabase/templates/magic_link.html` into "Magic link" and `confirmation.html` into "Confirm signup". Until then, sign-in links from the default template still work, but only in the browser that asked for them (DECISIONS.md D6).
9. Run the security advisor (Advisors → Security). Expect no errors. These findings are expected:
   - "Signed-In Users Can Execute SECURITY DEFINER Function" on `is_admin()` and `start_demo()`;
   - "Anonymous Sign-Ins Allowed" on the user tables, because demo visitors are anonymous users;
   - "RLS Enabled No Policy" on `demo.template`.

   Run `supabase/tests/01_rls.test.sql` only against a staging or branch database: it creates (and rolls back) test users.

**When adding a table later:** with automatic grants on, a new table is readable and writable by the API roles until a migration revokes that, as `20261219000001_core.sql` does. Revoke and grant explicitly in the same migration, and add the table to the anon checks in `supabase/tests/01_rls.test.sql`.

### 2. Vercel

1. vercel.com → Add New → Project. Import `charlie-del-hash/YF-1` as a single project (not the multi-service import Vercel suggests for this repo).
2. Set **Root Directory** to `borgio` (Next.js is detected automatically).
3. Settings → Git:
   - set the **Production Branch** to `borgio`;
   - nothing to set for the **Ignored Build Step**: `ignoreCommand` in `borgio/vercel.json` (and in `dorsal/vercel.json` for the Dorsal project) overrides the dashboard setting. A push that doesn't touch the app's folder doesn't build it (DECISIONS.md D29).
4. Settings → Environment Variables. `NEXT_PUBLIC_*` values are built into the app, so redeploy after changing one.

| Variable | Where the value comes from | Scope |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | Production (+ Preview, see below) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → API Keys → Publishable | Production |
| `SUPABASE_SECRET_KEY` | Supabase → API Keys → Secret (**server only**) | Production |
| `NEXT_PUBLIC_SITE_URL` | `https://borgio-beta.vercel.app` (later your own domain) | Production |
| `BORGIO_RATE_LIMIT_SALT` | any long random string | Production |
| `CRON_SECRET` | any long random string. Vercel Cron sends it to `/api/cron/daily`; without it the daily housekeeping does nothing (D36) | Production |
| `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED` | `true` only after setting up the Google provider in Supabase | optional |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Cloudflare → Turnstile → your widget's site key. Set it **before** turning CAPTCHA on in Supabase | optional |
| `ANTHROPIC_API_KEY` | console.anthropic.com → API Keys (or `ant auth login` on your own machine) | optional |
| `BORGIO_LLM_MODEL` | defaults to `claude-opus-5-5` | optional |
| `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` | Meta for Developers → your app → WhatsApp | Phase 2 |

   **Preview deployments:** the free Supabase plan leaves no room for a separate staging project, so a preview with the keys would read and write the **production** database. And magic links can't return to a preview URL, because only the production URL is in Supabase's redirect list (deliberately: never `https://*.vercel.app/**`). So keep the keys on Production only. Previews then show an error page instead of touching real data. If you later want working previews, give them their own Supabase project (or Supabase branching on a paid plan) and list your own team's preview URLs in Supabase's redirect list.

5. Deploy the `borgio` branch to production.

### 3. Smoke test on the production URL

Steps 1–2 in a private browser window. Steps 3–5 in a normal window: a sign-in link only works in the browser that asked for it (until step 1.8), and clicking it in your email opens your normal browser, not the private window.

1. **Demo:** "Probar la demo" opens Mission Control with the demo banner. Ask the chat "¿Puedo comprar una casa de 220.000 €?". The answer is "Todavía no", with €59,400 needed, €1,500 short and €732.56 a month. The Passport shows the sample payslip and the "no uploads in the demo" notice.
2. **Approvals:** start "Recortar 200 €/mes" from Mission Control and approve it. The tracker shows €202.88/month found and approved, and the audit trail lists your approval.
3. **Sign-up:** request a magic link with an email that's a member of the Supabase organisation (the built-in sender only reaches those, until SMTP). Open the link **in the same browser** you asked from, and open only the newest email if you asked more than once (default template, see 1.8 and D33). You should land on onboarding. If not, the message on the sign-in page says why, and the Vercel logs have a `[auth/callback]` line with the reason. Finish it and check the Passport score.
4. **Upload:** as that real user, upload a PDF and verify a field with it, and download the Passport PDF.
5. **Your data:** Settings → download your data (JSON), then delete the account and check you land on the home page with the "deleted" notice.
6. **Admin**, once (safe since D30: your own screens still show only your data): make your own account admin in the SQL Editor with `update profiles set role = 'admin' where id = (select id from auth.users where email = '<you>');`, then open `/admin`.
7. **Logs:** Vercel → the deployment → Logs: no errors during the above. `/admin` → "Errores del servidor" keeps server errors and failed sign-in links for 30 days (D36), so check it there too.
8. **Daily housekeeping**, the day after: Vercel → the project → Settings → Cron Jobs shows `/api/cron/daily` ran (around 04:00–05:00 UTC on Hobby), and `/admin` lists no `cron` or `housekeeping` errors.

**Results on 2026-12-21** (run by Claude in Chrome and Carlos):

| Step | Result |
|---|---|
| 1. Demo | Passed |
| 2. Approvals | Passed |
| 3. Sign-up | Passed once "Confirm email" was off and the link was opened in the asking browser (D33) |
| 4. Upload | Passed: both test PDFs uploaded and stored, net income and savings verified with them, Passport PDF downloaded |
| 5. Your data | Export passed (`data.exported` recorded). Deletion: not tried yet |
| 6. Admin | Passed: `/admin` lists both accounts, and the admin's own screens show none of the demo's data (D30) |
| 7. Logs | No errors or 5xx in the hour available (Hobby keeps logs for 1 hour). After #18, the error log on `/admin` was empty |
| 8. Daily housekeeping | Passed: run by hand from Vercel at 16:41 UTC, answered 200. The shared `chat` rate-limit window was counted with a hashed key |

Vercel's Hobby plan is for personal, non-commercial projects. Move to Pro before charging or launching commercially (the plan as of 2026-12-21: stay on Hobby until it's ready, then move).

## What Phase 2 needs

- **WhatsApp Business**: a Meta app, a verified business number, and a phone-linking flow. Then implement `send` in `lib/messaging/channel.ts`. The Coordinator already handles any channel.
- **PSD2**: a contract with an aggregator authorised by the Banco de España. That turns on "bank-verified" data and automatic subscription detection.
- **Partners**: a registered real-estate credit intermediary (Banco de España register) for the broker share, insurers registered with the DGSFP, and CNMV-authorised entities for investing. Commission disclosure is already written.
- **Payments** (Stripe) once pricing is validated.
- **A more frequent cron** (Vercel Pro, or pg_cron). On Hobby, missions left half-way and the plan's tasks wait for the daily run when nobody opens the app (D40).
- **Legal**: a lawyer's review of the drafts, processor DPAs, and the operator details in the placeholders.

## Known limitations

- The mortgage assumptions (80% LTV, 35%/40% ratios, Euribor 2.25%, fixed rate 2.9%) are labelled defaults and must be checked with a broker before launch.
- Purchase taxes are each region's general rate for resale homes as of September 2026 (`lib/calculators/purchase-costs.ts`, D41). Regions change them, usually every January: in December 2026 the press reported a lower rate for some main homes in Navarre from 2027, and the Comunidad de Madrid has announced 4% for buyers under 40 (not confirmed in the BOCM yet). Madrid also already takes 10% off the tax for a main home up to €250,000 (art. 30 bis): with it, a buyer like Lucía would be €180 short, not €1,500. Reduced rates and new homes aren't covered.
- Rate limits are counted in Postgres and hold across server instances (D35). If that call fails (for example before migration `20261221000005` is applied), they fall back to counting per instance.
- Until SMTP is set up, only members of the Supabase organisation receive sign-in emails, a few per hour. Anyone else can try the demo, but can't sign up.
- Without `ANTHROPIC_API_KEY` the chat understands a fixed set of questions (`lib/agents/coordinator/intents.ts`, tested with everyday phrasings). Anything else gets the help message and suggested questions.
- Vercel's Hobby plan keeps runtime logs for 1 hour. Server errors and failed sign-in links are also kept for 30 days on `/admin` (D36).
- Old demo visitors are deleted by the daily cron, and a few more whenever a demo starts (D32, D36). On Hobby the cron runs once a day, at a time within the hour.
- Supabase pauses a free project after about a week with no activity. The daily cron queries the database, which should keep it active; if the project is ever paused, restore it in the Supabase dashboard.
- The statement import (D44) has only been tried with made-up files. The first real one from each bank may need a new heading in `lib/statements/columns.ts` or a new company in `companies.ts`.
- Google sign-in is wired but not tested end to end: it needs your Google Cloud client.
- The legal pages are drafts with placeholders.

## What's next

`ROADMAP.md` has the current plan, its progress and the usability measurements.
These still need you:

1. **SMTP and a domain to send from** (steps 1.7–1.8), so people outside your Supabase organisation can sign up. Then Turnstile, in the order in step 1.6.
2. **The operator's details in the legal pages**, and a lawyer's review. Vercel Pro before launching.
3. **Real people:** five home buyers in Madrid, and a mortgage broker to check the assumptions. Then a PSD2 aggregator and a registered broker.
4. **The account-deletion test in production** (section 3, step 5).
