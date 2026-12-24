# Borgio: roadmap and progress

The run approved on 2026-12-22: make Borgio easier to use, make the 90-day plan
work after it's approved, and use each region's real purchase costs. One PR per
increment into `borgio` (production). `HANDOVER.md` describes what exists;
this file says what's next, so work can resume from here.

| # | Increment | Status |
|---|---|---|
| 1 | Home: one next step, nothing empty; read what you approve (D37) | done, #20 |
| 2 | Onboarding review, shorter Passport (D38) | done, #21 |
| 3 | Living 90-day plan: current week, tasks to tick off (D39) | done, #22 |
| 4 | Living 90-day plan: agents run their tasks, weekly check-in, "¿qué hago ahora?" (D40) | done, #24 |
| 5 | Purchase costs by region (D41), mortgage screen with its verdict always in view | done, #26 |
| 6 | Second UX round: savings, connected apps, Passport rows, permissions, chat height, plain words (D42) | done, #27 |
| 7 | Approved cuts counted once, safer proposals (D43) | done, #28 to #30 |

**Bank statement import**, approved on 2026-12-22. The file is read on the
user's device and only what they confirm is saved (D44).

| # | Increment | Status |
|---|---|---|
| 8 | Find the bills in a statement, check them, save them | done, #32 |
| 9 | Suggest monthly spending and income from the same file (D45) | done, #33 |
| 10 | Fix what the first real files show; old `.xls` if someone needs it | only if something comes up |

**Each increment:** tests first, build, all checks, an independent review, PR,
CI, merge, then a check on production. **Stop and ask** for anything that needs
a schema change, a secret, or a pricing or legal decision.

**Later, not in this run:** reading payslips and PDF statements, SMTP and a domain, Turnstile, the legal pages' operator
details, the account-deletion test in production.

**Known, not fixed yet:** someone who lowers their spending in the Passport
before marking a cut as done, or without marking it, has that cut counted twice
(D43).

## How easy is it to use? (`scripts/ux-audit.mjs`)

Measured on a 390 × 844 phone, in screens. "Key element" is what someone opens
the screen for; below 1.0 it's visible without scrolling.

| Screen (user) | Length before | Length now | Key element before | Now |
|---|---|---|---|---|
| Home (new) | 3.0 | 1.3 | 0.97, under the tab bar | 0.16 |
| Home (demo) | 3.1 | 1.3 | 1.06 | 0.20 |
| Passport (new) | 5.1 | 3.4 | what's missing: documents, at 4.07 | 0.29 |
| Passport (demo) | 5.9 | 4.7 | 4.72 | documents after the data, as visitors can't upload |
| Mortgage (new) | 3.0 | 3.0 | verdict below nine sliders | 0.45, and it stays in view |
| Savings (demo) | 2.3 | 1.7 | "look for cuts", at 1.49 | 0.47 |
| Connected apps | 3.1 | 1.4 | | |
| Settings (demo) | 2.6 | 2.1 | | |
| Chat (demo) | 1.2 | 1.0 | first message cut off by the text box | whole |
