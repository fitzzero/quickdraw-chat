---
paths:
  - "apps/web-experimental/**/*"
---

# The experimental web app

A second web app, drawn on a canvas by `@fitzzero/quickdraw-ui`, beside the
standard one in `apps/web`. Both have the same server, session and live data.

- **No React, no Next.js, no Material UI.** quickdraw-core comes from
  `@fitzzero/quickdraw-core/client/core`. Its `/client` entry brings React
  along, and then `scripts/build.ts` refuses.
- **It has no server of its own.** The standard app's build runs `bundle`
  here first, which puts plain files into `apps/web/public/experimental/`.
  Next.js serves them under `/experimental` (`apps/web/next.config.mjs`).
- **Both apps have the same addresses,** this one with `/experimental` in
  front, and the switch in each relies on it. A page that is only here has to
  lead back to `/`.
- **A new page** takes its address in `start()` (`src/main.ts`). Its drawing is
  a function of the screen's size and the data, as in `src/home.ts`. Its live
  data is a file that knows no page, as `src/live.ts`, so a test runs it
  against the real server (`src/live.int.test.ts`).
- **The browser tests of the standard app are this app's too**
  (`apps/browser-tests`). A page that does what the standard one does goes into
  the list in `apps.ts`, and its tests have to pass. They need real links,
  buttons, fields, headings, rows, dialogs and a `main`, with the standard app's
  names. These may be invisible, but they lie where the thing is drawn, or a
  click goes nowhere.
- **Sign-in is the standard app's:** leave the page's address in
  `sessionStorage` under `returnTo` and go to `/auth/login`.

## quickdraw-ui

- **Pinned:** `package.json` names one commit of its repository. For a newer
  one, change the commit in that line and run `bun install`. `bun add` writes
  a second line beside it.
- **From disk:** with `QUICKDRAW_UI=../quickdraw-ui` in `.env.local`,
  `bun run dev` links that folder instead, and a change there is on the page
  after a reload. Its types count too: when they are red, the folder may be
  half-finished. `bun install` brings the commit back, and a build takes
  nothing else.
- **The lab** (`/experimental/lab`) is quickdraw-ui's own `demo/` folder:
  every `index.html` with the `main.ts` beside it.
