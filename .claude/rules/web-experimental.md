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
- **An agent has no connection that stays** (`agents.ts`). It calls `read`,
  `change`, `point`, `ask` and `wait` over HTTP, with a key for boards (`auth.md`),
  and only agents may. The others see it for a minute after each call, and one
  person has five of them at a board at most.
- **Each call says up to which stroke the agent knows the board** (`at`), and each
  answer tells what the others have done since. Its lines and addresses are read on
  the drawing as it was then. The server keeps none of that, so an answer that gets
  lost loses nothing. The MCP server's tools (`apps/api/src/board-tools.ts`)
  remember it, and bring the page about the language with the first answer.
- **`wait` answers when it's an agent's turn** (`listeners.ts`): a person has drawn or
  said something, and everybody has rested for 2.5 seconds. A hand that draws,
  carries or types isn't resting, until it hasn't moved for 30. Agents don't wake
  each other. While one waits, nothing asks the database and nothing ticks. As long
  as it has only looked at a board it doesn't wait there: it's its turn, and people
  wait for it.
- **A page says when its hand lets go,** with the next hand or with a stroke.
  Otherwise the agents wait half a minute longer.
- **What stands at the end of another answer, `wait` tells again,** because an agent
  that is busy drawing passes over it. So the tools have two numbers for each board:
  what the agent has seen, and what it has heard.
- **An agent's question is a remark with `asks`.** It has one open at a time. Whoever
  answers takes it away and leaves a remark with words, in one stroke. A question
  whose box is gone isn't open any more, and nobody has answered it.
- **`fits.ts` tells an agent what it can't see:** what sticks out, and words that
  don't fit. quickdraw-ui does the layout, with the widths of one font.
- **`board-page.ts` in the API's tests is a whole page without a picture,** on
  the typed client. A test in which somebody waits because they keep the server busy
  takes their turn with `takeATurn` (`board-turn.ts`). After real strokes the wait
  depends on the machine. An agent's own turn has a test with a clock that it moves
  (`board-wait.int.test.ts`).
