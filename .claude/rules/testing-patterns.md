---
paths:
  - "**/*.test.ts"
  - "**/*.test.tsx"
  - "apps/api/src/__tests__/**/*"
  - "apps/web/src/__tests__/**/*"
  - "apps/browser-tests/**/*"
  - "apps/**/__budgets__/**/*"
  - "apps/**/__access__/**/*"
  - "packages/db/src/testing.ts"
  - "**/vitest*.config.ts"
---

# Testing Patterns

What every service's tests cover (an access matrix, live behavior, budgets,
error codes) and the testing helpers (`createTestApp`, `describeAccessMatrix`,
`expectBudget`, `renderWithQuickdraw`, `createMockClient`) are in the linked
`quickdraw-testing.md`. This is this app's set-up.

## Lanes

- **Unit** (`*.test.ts`, not `.int.`): pure logic, no database
  (`bun run test:unit`): the API's utilities, the PWA helpers.
  <!-- ── quickdraw-game:start ── -->
  Also the bench's metrics, and the shared package's game tests: the sim,
  its loop and the snapshot codec.
  <!-- ── quickdraw-game:end ── -->
- **Integration** (`*.int.test.ts(x)`): the real server against a real
  database (`bun run test:int`). The API's suites are
  `apps/api/src/__tests__/services/*.int.test.ts` (CI shards them by file,
  discovered at run time); the web's is `apps/web/src/__tests__/*.int.test.tsx`.
- `bun run test` runs both. Always through `bun run`, never bare `bun test`.
- A test has a minute, in the configs, and what a page has to show has 5 seconds
  (`dom-setup.ts`). `vi.waitFor` has the same 5 seconds, from the set-up files
  (`utils/patient-wait.ts`), unless a call names its own timeout. All are only
  there to end what hangs: `bun run test` runs all lanes at once, and then a test
  can take several times as long as by itself. On a small computer,
  `bun run test --concurrency=1` runs one after the other.
- **Browser** (`apps/browser-tests/tests/*.spec.ts`): every page in a real
  Chromium (`bun run test:browser`, below).

## The database (dual mode)

`testDatabase` in `packages/db/src/testing.ts` is quickdraw's (`@fitzzero/quickdraw-core/testing/prisma`), and picks it.
`utils/global-setup.ts` and `setup.ts` in `apps/api/src/__tests__` only call it:

- **No `TEST_DATABASE_URL`** (the local default): each worker boots an
  in-memory PGlite (under jsdom too) from a template dump cached by a
  fingerprint of the migrations. No PostgreSQL needed; the API's suites run
  in seconds. A nested `tx.$transaction(...)` runs there as on PostgreSQL.
- **`TEST_DATABASE_URL` set** (CI): real PostgreSQL, a database per worker
  cloned from a migrated template (`test_quickdraw_starter…`). Only there does
  `silent-database.int.test.ts` run: the database in memory has no line that
  could go silent (`utils/silent-line.ts`).
  <!-- ── quickdraw-experimental:start ── -->
  Nor does `board-shares.int.test.ts` run in memory: one connection has no conflicts.
  <!-- ── quickdraw-experimental:end ── -->

`beforeEach` truncates every table (`testDatabase.eachTest`). A test about the line itself
puts a client of its own there with `testDatabase.use(client)`, and `testDatabase.open()` leads
back. Seed with `seedTestUsers()` (an admin, a moderator
and a regular user with fixed grants: never widen them, tests rely on the
exact levels) and the factories in `apps/api/src/__tests__/factories/`
(`createTestUser`, `createTestChat`, `createTestMessage`), which write
through the untracked `testPrisma`.

## The test app

`startTestApp()` (`apps/api/src/__tests__/utils/app.ts`) is quickdraw's
`testServer` over `app.ts`, with:

- every service, over the test database;
- the production grants (`User.serviceAccess` over
  `SERVICE_DEFAULT_ACCESS`);
- `strictWarnings: true`, so an N+1 read, an unbounded read or a nested
  write in a call fails the test that made it.
  <!-- ── quickdraw-game:start ── -->
  With the game: a game runtime with a fixed seed and no NPCs (tests drive
  `loop.tickOnce()`; the loop never starts); the game service's own
  `onRoomLeave` and `onHostLeave` run in it as in production, and it serves
  peer links (`peers: true`): `party.int.test.ts` hosts a party with a
  Node client (`defineHost` from the typed client's core) to check them.
  <!-- ── quickdraw-game:end ── -->

Close it in `afterAll`. Then:

- Call as a user with `app.as(user(userId))`, or over a real socket with
  `app.connect(user(userId))`; both load the user's grants at each call, as
  production does. `user(id)` and `agent(id)` (`utils/app.ts`) give the
  principal its kind, without which the app's services refuse every call
  (`FORBIDDEN`). `null` is the anonymous caller.
- `subscribeEntity` and `subscribeScope` in `utils/app.ts` open a row or a
  collection scope over a socket and return the server's answer; assert on
  `app.frames` (`waitFor({ event: "qd:c", userId })`), not internals.
- No test sends a real push: `setup.ts` empties the three `VAPID_` settings. A test that
  wants to see one mocks the push service with a `transport` of its own (`push.int.test.ts`).
- A test of the sign-in or of a REST route asks the whole app, as `index.ts` starts it:
  `serveApp()` (`utils/auth.ts`), with its limits. Sign in there with
  `issueSession(app.keys, userId, { provider: "test" })`. Only one app at a time can be a
  test file's, since `qd` speaks to the one that was made last.

## What this app's suites pin

- Each service's `describeAccessMatrix` (in its `*.int.test.ts`), with a
  case for every method it serves, its admin kit's included: an owner or
  member, a stranger, a service-wide grant where it matters, anonymous,
  and an agent (`agent(id)`) wherever a service or a method narrows its
  `kinds`, with a service-wide grant too (no grant lets an agent past it).
  A mutation that consumes its row takes an `input` factory, so every cell
  gets a fresh row. A change to who may call a method shows up here first.
- The access snapshot (`access-snapshot.int.test.ts`, quickdraw's
  `snapshotAccessMatrix`): every method, entity subscribe and collection
  scope of every service, and each stream with `kinds` of its own, against
  one seeded set of rows, as callers at
  each level on the rows (an owner at Admin, a moderator at Moderate, a
  member at Read, a stranger), two with a service-wide grant on every
  service and no row (Admin, Moderate), an agent acting for the owner and
  one for the Admin, and anonymously, in
  `__access__/access-snapshot.int.test.ts.json`. A change that moves a cell
  fails, naming it and whether it opens or closes access; when the change
  is meant, run the suite again with `QD_UPDATE_ACCESS_SNAPSHOT=1` and
  commit the file with it. Under CI (`CI=1`) a missing file, an added or
  removed cell and that variable fail, so the file goes in the commit that
  moved it. A new service needs its row in the suite's `seed` and `rows`.
  Give `inputs` where a made input fails (the linked
  `quickdraw-testing.md`): the suite asserts `report.inconclusive` is
  empty; never loosen a schema for it.
  <!-- ── quickdraw-game:start ── -->
  The seeded world is not the one the sim runs, so the game's play methods
  answer `NOT_FOUND` after their access check and never reach the sim,
  which a reset of the database cannot undo; `scripts/strip-game.mjs`
  drops the game's cells from the file.
  <!-- ── quickdraw-game:end ── -->
- Budgets in `apps/api/src/__tests__/services/__budgets__/`, one file per
  suite: the chat list (30 chats), a message to 3 subscribers, a document
  share with 2 subscribers.
  <!-- ── quickdraw-game:start ── -->
  The game's suite has a player's first join of the world.
  <!-- ── quickdraw-game:end ── -->
  <!-- ── quickdraw-experimental:start ── -->
  The boards' suites have a stroke (one statement), a hand (none), an agent's
  wait (none as long as it lasts), a word, and a knock (one statement, the
  same with a board behind the door or none). The inputs' suite has the first
  visit, the next one (one statement) and a change.
  <!-- ── quickdraw-experimental:end ── -->
  Commit the file `expectBudget` writes; under CI a step that grows (or
  shrinks without a commit) fails.

## Web tests

- `apps/web/src/__tests__/chat.int.test.tsx` renders the real pages and
  components with `renderWithQuickdraw` against the API's test app (the
  web's integration config reuses the API's database set-up, plus
  `dom-setup.ts`, which calls `installJsdomShims()` for what jsdom lacks
  and puts jsdom's storage where Node 25+ hides it; the unit config loads
  it too).
- Component tests without a server use `createMockClient(contracts)`; a
  component that reads `useQuickdraw()` renders inside `mock.$Provider`,
  with the session set by `mock.$session({ userId, serviceAccess, ... })`,
  or by the provider's `session` prop for its subtree alone.
  <!-- ── quickdraw-storybook:start ── -->
  Storybook renders on it too, a provider per story (`storybook.md`).
  <!-- ── quickdraw-storybook:end ── -->

## Browser tests

`bun run test:browser` uses every page as people do, on a desk and a phone. It
builds the web app into `.next-browser` first. Its Chromium comes with
`bun run --cwd apps/browser-tests playwright:install`, once.

- **A test finds things by role, name and text,** because the same tests run
  against every web app; lint refuses the rest. When a name is there twice, look
  inside `main(page)`: a phone's closed drawer keeps its words in the page. No
  brand names: another app has another one.
- **It says which pages it needs** (`describePage`), and `apps.ts` says which
  pages each app has. The tests of a page that isn't in the list are left out as
  "not built".
- **`test` comes from `fixtures.ts`,** never from quickdraw. It is quickdraw's
  (`@fitzzero/quickdraw-core/testing/browser`), with the app under test, and `rows`.
  Every page comes from `open`. Nobody hears what goes wrong on Playwright's own `page` and `context`.
  An exception is the page without scripts in `frame.spec.ts`: it needs `javaScriptEnabled: false`, so it has a window
  of its own.
  <!-- ── quickdraw-game:start ── -->
  So have the game's players (`game/client.ts`), and their tests look for errors themselves.
  <!-- ── quickdraw-game:end ── -->
- **Each worker has a server and a database of its own, in memory.** `server.as("admin")` acts for
  somebody without a page, `server.refuseNext(method)` fails a call, `server.stop()`
  and `server.start()` are a deploy. The demo's three are `"admin"`, `"moderator"` and `"user"`,
  and anybody else is `{ id }`: another name makes somebody new, without rights.
- **Each test starts from the demo's rows** (`packages/db/src/demo.ts`), written
  that moment: they are newer than any row dated back, and an app without a
  carve-out's part has fewer. A test that counts or scrolls brings its own.
- **Wait for what the page shows,** never by the clock, also between a click that
  leads elsewhere and the next step.
- **What is done until it goes well** goes through `again` (`steps.ts`), which has more
  patience each time: with the same short limit each time, a slow computer never gets there.
  It looks first whether it's done already. A press that changes something is made once.
- **Whoever prepares a page before it loads** calls `open(who)` without an address, and then `page.goto`.
- **What a test holds back or refuses is for one page,** and `open` with an address answers before that
  page's own code has come. So whoever holds the code of the next page waits for this one
  first, and whoever changes what the next page gets leaves this one before that.
  <!-- ── quickdraw-experimental:start ── -->
  `holdCode` and `leave` (`pages-steps.ts`) do it.
  <!-- ── quickdraw-experimental:end ── -->
- **A run that is killed leaves nothing behind,** also with `kill -9`: quickdraw ends the
  build and Playwright with `run.ts`, and the web server with Playwright. `run.ts` looks once a second
  whether the command that somebody has typed is still there (`ends-with-its-run.ts`).
- **CI runs a sixth on each of six machines** (`--shard`): three take the desk and three the
  phone, because that's the order of the projects in `playwright.config.ts`. The check
  `browser-tests` stands for all six.
- A page that logs an error fails its test, and so does one that its own policy
  refuses something: quickdraw's `open` hears both. There are no retries: a test that
  fails now and then is a fault to find. `test-results/` has the page as text and
  a trace of each failure; CI uploads it.
