# The demo

Dorsal in three files, with invented people and nothing behind it. For showing
the app to somebody without an account, a network of real plans, or a server.

```sh
pnpm demo:build        # writes demo/dist: index.html, demo.js, demo.css
npx serve demo/dist    # or any other way of serving a folder
```

It is the app's own source, not a copy of it: the pages, components, copy, level
scales and dates are imported from where they live. Three things stand in for
what needs a server, and `build.mjs` swaps them at bundle time:

| File | Instead of |
|---|---|
| `src/backend.ts` | every query and server action |
| `src/supabase.ts` | the Supabase clients, Realtime included |
| `src/stand-ins.tsx` | maps, share sheet, push, installing, selfies, the account panel |

`src/cast.ts` is who is in it and `src/words.ts` is what it says that the app
does not. Dates hang from the day it is opened, so it does not go stale by
itself.

## Keeping it honest

- `src/contract.ts` holds every stand-in to the app's own signature. Change what
  a query returns, or add one, and `pnpm typecheck` points here.
- `build.mjs` stops if a swapped file has moved, or if server code gets in.
- `e2e/demo.spec.ts` walks everything on the "Qué probar" list, under a content
  policy that allows no outside requests except the two typefaces. It runs with
  `pnpm test:e2e`.

## What it is not

A second implementation. It knows enough of the rules for those flows to behave
as they do, and no more; the database is the only place they are really decided.
The companions answer from a list. Nothing is saved: reloading starts it again.

It is not deployed by anything. To put it somewhere, build it and upload the
three files.
