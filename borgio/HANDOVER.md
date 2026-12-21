# Borgio — handover

The first working version of Borgio is built and verified against a local
Supabase stack, as agreed ("local only for now"). It is **not deployed yet**:
the cloud projects need accounts only you can create. The section on going
live below lists the exact steps.

## What was built

| Area | What works |
|---|---|
| Auth & onboarding | Magic-link sign-in (works in any browser), Google behind a flag, a conversational onboarding that builds the Passport and resumes where you left off, one-click **demo mode** with the fictional Lucía Martín |
| Financial Passport | 27 fields in 10 sections, each with source, date and confidence; completeness score; editing; document upload to private storage; "verify with document"; PDF summary; share-with-broker behind an approval |
| Mortgage | Tested calculators (payment, affordability, debt ratio, +2-point stress test, fixed vs variable on an editable Euribor, total cost, deposit and purchase costs); live simulator; **Mortgage-ready in 90 days** with a week-by-week plan from the user's actual gaps |
| Agent engine & Mission Control | Missions as visible steps with evidence; one step per tick; approval gates; per-agent permissions; a pause-all switch that really stops work; approvals inbox; live activity feed; task board; proof-of-value tracker; tamper-proof audit trail |
| Chat | WhatsApp-style chat with the Coordinator; the required prompts in Spanish and English; mission and approval cards inline |
| Savings & previews | Recurring costs, goals, "Cut €200/month", "€10,000 emergency fund"; honest previews for Connected Apps, Investing (education-only simulator) and Insurance/Marketplace |
| Business & compliance | Pricing hypothesis page, rate-limited waitlist, role-gated admin, legal drafts, JSON export, account deletion that really deletes, Spanish-first UI with English |

## Evidence

All run in this environment on the final commit:

- `pnpm test`: **110 unit tests** pass: calculators (reference payments checked independently to 50 digits), the engine (approvals, rejection, pause, permissions, concurrent ticks), intents, the LLM number guard, the money parser, i18n parity, the webhook signature check.
- `pnpm test:integration`: **3** tests run real missions through the Supabase store; parallel approvals resolve exactly once.
- `pnpm test:sql`: the RLS suite passes as user A, user B, an admin, anon and a demo visitor. It checks reads, writes, column grants, the provenance trigger, the append-only audit log, the function privileges and the storage folder rule.
- `pnpm test:e2e`: **13 Playwright tests** pass against a production build and the local stack. They cover:
  - a magic-link sign-up through the local inbox, onboarding, the Passport score, upload, verification and the PDF;
  - "¿Puedo comprar una casa de 220.000 €?", answered with €66,000 needed, €1,500 short and €732.56/month;
  - approving and rejecting, with the audit trail checked;
  - pause-all stopping a mission;
  - data export, then account deletion checked from outside the app;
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
| | **Background work**: missions advance while the app is open; there's no scheduler |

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
   Or paste each file of `supabase/migrations/`, in order, and then `supabase/seed.sql`, into the SQL Editor. If you used the SQL Editor and later switch to the CLI, first mark those migrations as applied with `supabase migration repair --status applied <version> …`.
4. Authentication → URL Configuration:
   - **Site URL** = your production URL.
   - **Redirect URLs** = `https://<your-domain>/**`. For previews, list your own Vercel team's URLs, never `https://*.vercel.app/**`, which would cover every site on the domain.
5. Authentication → Sign In / Providers: turn **Anonymous sign-ins** on (the demo needs it).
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

1. vercel.com → Add New → Project. Import `charlie-del-hash/YF-1`.
2. Set **Root Directory** to `borgio` (Next.js is detected automatically).
3. Settings → Git → set the **Production Branch** to `borgio`.
4. Settings → Environment Variables:

| Variable | Where the value comes from | Scope |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | all |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → API Keys → Publishable | all |
| `SUPABASE_SECRET_KEY` | Supabase → API Keys → Secret (**server only**) | all |
| `NEXT_PUBLIC_SITE_URL` | your production URL, e.g. `https://borgio.es` | production |
| `BORGIO_RATE_LIMIT_SALT` | any long random string | all |
| `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED` | `true` only after setting up the Google provider in Supabase | optional |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Cloudflare → Turnstile → your widget's site key. Set it **before** turning CAPTCHA on in Supabase | optional |
| `ANTHROPIC_API_KEY` | console.anthropic.com → API Keys (or `ant auth login` on your own machine) | optional |
| `BORGIO_LLM_MODEL` | defaults to `claude-opus-5-5` | optional |
| `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` | Meta for Developers → your app → WhatsApp | Phase 2 |

5. Deploy. Then open the URL and try the demo, a magic-link sign-up, the €220k question, an approval, the audit trail, an upload, export and deletion.

## What Phase 2 needs

- **WhatsApp Business**: a Meta app, a verified business number, and a phone-linking flow. Then implement `send` in `lib/messaging/channel.ts`. The Coordinator already handles any channel.
- **PSD2**: a contract with an aggregator authorised by the Banco de España. That turns on "bank-verified" data and automatic subscription detection.
- **Partners**: a registered real-estate credit intermediary (Banco de España register) for the broker share, insurers registered with the DGSFP, and CNMV-authorised entities for investing. Commission disclosure is already written.
- **Payments** (Stripe) once pricing is validated.
- **A scheduler** (Vercel Cron or pg_cron calling `tickAll`) so missions finish with the app closed, and a shared rate-limit store (Upstash/Postgres) in place of the in-memory one.
- **Legal**: a lawyer's review of the drafts, processor DPAs, and the operator details in the placeholders.

## Known limitations

- The mortgage assumptions (80% LTV, 35%/40% ratios, 10% costs, Euribor 2.25%, fixed rate 2.9%) are labelled defaults and must be checked with a broker before launch.
- Rate limiting is per server instance until a shared store replaces it.
- Google sign-in is wired but not tested end to end: it needs your Google Cloud client.
- The legal pages are drafts with placeholders.

## Recommended next three steps

1. **Deploy**: create the Supabase (Frankfurt) and Vercel projects with the steps above, including real SMTP and CAPTCHA, and run the go-live checklist on the live URL.
2. **Validate with people**: put the demo and the 90-day mission in front of five people buying a home in Madrid, and check the assumptions and the 90-day plan with a mortgage broker.
3. **Line up Phase 2 partners**: start conversations with a PSD2 aggregator and a registered mortgage broker. In parallel, get the legal review done so the share-with-broker approval can become real.
