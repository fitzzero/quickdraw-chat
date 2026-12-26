---
paths:
  - "apps/web-experimental/**/*"
  - "apps/api/src/services/board/**/*"
  - "apps/api/src/board-tools*"
  - "apps/api/src/auth/board-keys.ts"
  - "apps/api/src/__tests__/**/board*"
  - "packages/shared/src/contracts/board.ts"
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

- **Pinned:** this app, the API and the shared package name the same commit of
  its repository, because the page of a board and the server that keeps it have
  to agree. `bun run --cwd apps/web-experimental ui:update` takes the newest one
  in all three, checks the types, draws on a board and opens each page of the
  lab in a real browser. Then have a look at `/experimental/lab` yourself.
- **It comes as TypeScript,** which Node refuses inside `node_modules`. So the
  API's build takes it in (`noExternal` in its `tsup.config.ts`), and the browser
  tests, which run the API from its source, read it through a hook
  (`apps/browser-tests/fixtures.ts`).
- **From disk:** with `QUICKDRAW_UI=../quickdraw-ui` in `.env.local`,
  `bun run dev` links that folder instead, and a change there is on the page
  after a reload. Its types count too: when they are red, the folder may be
  half-finished. `bun install` brings the commit back, and a build takes
  nothing else. The API keeps the pinned commit, also then.
- **The lab** (`/experimental/lab`) is quickdraw-ui's own `demo/` folder: each
  `index.html` with the `main.ts` beside it. `scripts/build.ts` finds them, and
  gives each page its way back to the app. `demo/box/` is `/experimental/lab/box`.

## Boards

A board is a drawing that people and agents change together. It has a server
so far (`boardService`) and no page.

- **What a box, a stroke or a hand is, only quickdraw-ui knows.** Its `Room`
  puts strokes in order on the server, its `Copy` does it for a page, and
  `wrongSent` and `wrongHand` refuse what no drawing can have. Code here that
  would have to know what a box is belongs over there. The contract only says
  who may do what, and how much at once.
- **A page enters first,** with `enter({ id, page })`, on every new connection.
  Then it follows `strokes` and `hands`, and only then it sends. By `enter` the
  server knows whose hand it is, whether it may draw, and what is free again when
  the socket goes. It also looks whether another server has drawn on the board.
- **Then one stroke at a time.** One without an answer goes again with the same
  `id`, also on another connection and after a restart, and is drawn once.
- **`FORBIDDEN`, `NOT_FOUND` and `VALIDATION` are final:** the page takes the
  stroke back and says why. After any other error it keeps it. `CONFLICT` says
  that it has to enter first, or once more, because its level has changed.
- **Whoever keeps the server busy waits** (`inTurn` in `rooms.ts`), ten times as
  long as their last stroke took. A hand never notices.
- **`strokes` begins with the whole board** and goes on with every stroke. The
  whole board can also come again in the middle. `hands` begins with everybody
  who is there. A hand with nothing in it has gone.
- **Whoever may only look** is seen where they point. They hold nothing, so they
  can't keep others from drawing.
- **An open board lives in memory** (`open-board.ts`), and its row follows. So
  nothing else writes a board's `drawing`, `beside` and `n`, and no second
  process has boards: the MCP server doesn't serve them. A server root makes
  them with `createBoards`, and closes them before its server, as `index.ts` does.
  From then on it takes no stroke, so everything that was answered is stored.
- **Two servers can have a board open, during a deploy.** Whoever finds the row
  written by the other one takes it, and does its own strokes again on it
  (`again.ts`). What can't be done again is in the log.
- **An agent has no connection that stays.** It reads and writes text with
  `read` and `change` (`agent.ts`), over HTTP and with a key for boards
  (`auth.md`). Only agents may call them. The others see it for a minute after each
  call, and one person has five of them at a board at most. Its lines are read
  on the drawing as it was at the stroke that it has seen (`at`). The MCP
  server's tools (`apps/api/src/board-tools.ts`) remember that, and bring the page
  about the language with the first answer.
- **`board-page.ts` in the API's tests is a whole page without a picture,** on
  the typed client. A test in which somebody waits for their turn takes it with
  `takeATurn` (`board-turn.ts`). After real strokes the wait depends on the machine.
