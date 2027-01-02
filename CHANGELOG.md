# Changelog

## The quickdraw-ui app runs on Cloudflare without Next.js (2027-01-02)

No migration. It's only for an app that kept the quickdraw-ui one. The Deploy workflow still brings both apps to Cloudflare.

Such an app takes over `apps/web-cloudflare/alone`, `scripts/served.ts` of `apps/web-experimental`, and `run.ts`,
`alone.config.ts` and `alone-cloudflare.config.ts` of `apps/browser-tests`. With them come `start:alone` in the `package.json`
of `apps/web-cloudflare`, the `tsconfig.json` and the `turbo.json` there, `test:alone-cloudflare` in the `package.json` at the
root and in that of `apps/browser-tests`, the new files in `knip.json`, and both new steps of the job `alone` in
`.github/workflows/ci.yml`.

**If you have pages of your own there,** each needs its line in `run_worker_first` of
`apps/web-cloudflare/alone/wrangler.jsonc`. A unit test says which one is missing.

### Added

- **`apps/web-cloudflare/alone`** is a small Worker that sends the folder of `bun run build:alone`. It leads plain http on to
  https, and an address with a slash at its end to the one without. What isn't there is a 404 that no browser keeps.
  `bun run --cwd apps/web-cloudflare start:alone` shows it, `bun run test:alone-cloudflare` tries it, and so does CI.

### Changed

- **`scripts/served.ts` also asks for an address with a slash at its end,** on every server. `deploy.yml` asks production with
  it.

## One develops the quickdraw-ui app without Next.js (2027-01-02)

No migration. It's only for an app that kept the quickdraw-ui one.

Such an app takes over `scripts` and `src/ours.ts` of `apps/web-experimental`, and `develop-steps.ts` with
`tests/develop-here.spec.ts` of `apps/browser-tests`. With them comes `dev:alone` in the `package.json` and the `turbo.json` of
`apps/web-experimental`, and in the `package.json` at the root.

### Added

- **`bun run dev:alone`** shows the quickdraw-ui app by itself at `localhost:3000`, with the API. A change is on the open page
  at once, as with `bun run dev`, which still starts both apps. A phone in the same network gets it, too.

## The quickdraw-ui app runs without Next.js, too (2027-01-02)

No migration. It's only for an app that kept the quickdraw-ui one. In such an app, Next.js still sends both.

It takes over `apps/web-experimental/scripts`, `apps/web/next.config.mjs`, `apps/web-cloudflare/wrangler.jsonc` and
`apps/browser-tests`, all together: they have to agree on the names of the files. With them come `build:alone` and `start` in
the `package.json` of `apps/web-experimental`, the task `build:alone` in its `turbo.json`, `build:alone` and `test:alone` in
the `package.json` at the root, both new files in `knip.json`, and the job `alone` in `.github/workflows/ci.yml`.

### Added

- **`bun run build:alone`** makes the app a folder of its own, `apps/web-experimental/dist`, and
  `bun run --cwd apps/web-experimental start` sends it with quickdraw-ui's own server. It has the same addresses and the same
  protection. `bun run test:alone` tries it, and so does a job in CI.
- **`scripts/served.ts` also asks for the headers that protect a page,** for the icons and for the service worker, on every
  server. `deploy.yml` asks production with it.

### Changed

- **The name of each script and each style sheet says what is in it,** and nothing stands behind it any more, such as
  `?v=`. So one rule by path lets a browser keep them for a year, on every server. The number of the build in
  `next.config.mjs` is gone.

## The quickdraw-ui app is on quickdraw-ui 0.7.0 (2027-01-02)

No migration. It's only for an app that kept the quickdraw-ui one. Such an app takes over `apps/web-experimental`,
`apps/browser-tests`, and `apps/api/src/services/board` with the boards' tests in `apps/api/src/__tests__/services`, all
together. It writes `"@fitzzero/quickdraw-ui": "^0.7.0"` into the `package.json` of `apps/api` and `packages/shared` as well,
and `"scripts/data.ts"` into the entries of `apps/web-experimental` in `knip.json`. With the version alone, no page starts.

**Does your server have boards already?** Then there's no way back once somebody has drawn on one. A server with quickdraw-ui
0.6.0 can't read a board that the new one has stored, also when nothing new stands on it. So copy the table `boards` first,
and deploy the API before the web app, as `deploy.yml` does.
[While both servers run](DEPLOYMENT.md#a-deploy-while-people-draw), whoever is still at the older one reads that they have to
load the page again.

**If you have pages of your own there,** three things are different:

- Each page needs its `skin: ({ puts }) => puts(look)`, because `OurPage` asks for it. quickdraw-ui now asks the app for its
  look first. So in `pages.ts`, the app's own `skin` is `({ puts }) => puts`, and no longer an error.
- `fill` and `each` come from `@fitzzero/quickdraw-ui/draw/fill`. The build refuses a page that takes them from `/draw`.
- `rows.ts` is gone. Cards that go on in the next line stand in a `row.wraps`, such as
  `row.wraps({ Card: link.column.wide(250).rest.many({ … }) })`, and code gives them as one list.

**If you have a look of your own,** look at `around` in `names.ts`. quickdraw-ui sets the color around a page itself now, and
yours has to be the same: the one in `behind`, or the one in the middle when that runs from one to another.

**If something of yours reads `data-look` at `<html>`,** it's `data-wears` now. quickdraw-ui uses the other name itself.

### Added

- **Each look says its main colors once,** by quickdraw-ui's `palette`, and what one sees through is a share of one of them.
  So one line changes a color everywhere. No color has changed but the one around the pages in Quickdraw and in Book, which a
  phone also shows in its browser's bar.
- **An agent at a board hears apart from "Not done:"** which of its lines are done although one sees nothing of them yet,
  such as a part in a state that nobody has drawn. It also hears when a closed choice or a tick is narrower than its words.
- **Whoever follows somebody who may only look** sees a board from the side from which they look.

### Changed

- **Cards go by their own width,** on the home page and on the admin's. So in windows of 900 to 950 pixels, the home page has
  two beside each other, and no longer three. One or two cards alone share the whole line.
- **Each page loads about 20 KB more** (packed), the one with every input 31 KB, the library 43 KB, and a board 53 KB.
  quickdraw-ui has grown by that: its [changelog](https://github.com/fitzzero/quickdraw-ui/blob/main/CHANGELOG.md) says what is in there.
- **quickdraw-ui writes the drawings as data itself,** so two workarounds in `scripts/drawings.ts` are gone.
- **Each answer of a choice counts for what a board takes in memory.** A drawing can have 200 of them in one choice now.

## quickdraw 5.14.0 (2027-01-01)

No migration. Only tests have changed. An app takes the version with `bunx @fitzzero/quickdraw-codemod@latest upgrade .`.

### Changed

- **Whoever stops `bun run test:browser` while it builds gets 130 after Ctrl+C,** and 143 after a `kill`. It was 1 before.
  quickdraw's `runWatched` says that itself now, so `apps/browser-tests/run.ts` no longer listens for signals.

## quickdraw 5.13.1 (2027-01-01)

No migration. Only tests have changed. An app takes the version with `bunx @fitzzero/quickdraw-codemod@latest upgrade .`.

**If you have browser tests of your own that prepare a page before it loads,** call `open(who)` without an address, and then
`page.goto(addressOf("/…"))`. They no longer have to open another page first.

**If they take Playwright's own `page` or `context`,** take `await open(null)` in their place. Nobody hears any more what the
browser refuses those two.

### Fixed

- **Whoever stops `bun run test:browser` while it builds has stopped it.** After Ctrl+C, the tests began all the same.

### Removed

- From `apps/browser-tests`: `hearRefusals`, `endsWithPlaywright` and `BEGUN_BY`. quickdraw does all of that.

## quickdraw 5.13.0 (2027-01-01)

No migration. An app takes the version with `bunx @fitzzero/quickdraw-codemod@latest upgrade .`.

**If a service of yours sets `required: true` in `fieldOverrides` only so that the admin's form sends no `null`,** take that
out. A new entry whose text stays empty then gets its default again.

### Fixed

- **An administrator can empty a text that has a default or is optional.** The form sent `null` for it, which the server
  refuses. Now it sends an empty text, and `null` only for a field that is `nullable` in `adminMeta`. No field of this
  template was affected.

## The browser tests run on quickdraw's kit (2027-01-01)

No migration. Only tests have changed, and nobody who uses the app sees a difference.

The server, the set-up and the pages of the browser tests come from `@fitzzero/quickdraw-core/testing/browser`, and the
tests' database from its `testDatabase`. A fix to them comes with the next version of quickdraw. Every test is still there.

**If you have browser tests of your own,** they ask for `server` and `seeded` in the place of `api` and `demo`.
`server.as("admin")` acts for one of the demo's people, and `server.as({ id })` for anybody else. `webUrl` comes from
quickdraw.

**If you have integration tests of your own that bring a client,** call `testDatabase.use(client)` in the place of
`setTestPrisma(client)`, and `testDatabase.open()` to get back. `testDatabase.close()` takes the place of
`closeTestDatabase()`.

### Changed

- **With `TEST_DATABASE_URL`, the tests' databases are called `test_quickdraw_starter…`.** The ones before,
  `test_worker_…`, stay on your PostgreSQL until you drop them.
- **A page that a test opens in a second tab** fails its test, too, when it logs an error.
- **The netcode bench runs with `TEST_DATABASE_URL`, too.**
- **What a browser test does to boards** is in a fixture of its own: `boards.agentOf`, `boards.giveRoomFor`,
  `boards.talked` and `boards.newerDraws`.

### Removed

- From `apps/api/src/__tests__/utils`: `browser-server.ts` and `test-template.ts`.
- From `apps/browser-tests`: `cloudflare-setup.ts`, and `webUrl` in `apps.ts`.
- From `@project/db/testing`: `setTestPrisma` and `closeTestDatabase`.

## Notifications come from quickdraw 5.11.1 (2027-01-01)

No migration. Whoever gets notifications today keeps getting them.

Push notifications run on quickdraw's push kit: who has which browsers, sending, the service worker and the switch on the
account page. Some 900 lines that every app had a copy of are gone, and a fix to them comes with the next version of
quickdraw. `docs/pwa.md` says what is where.

**If you have set only some of `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`,** set all three or none. The API
refuses to start now, and names those that are missing. Before, it logged a line and sent nothing. On Cloud Run the private key
also needs a line in `deploy-api`'s `secrets` (`DEPLOYMENT.md`).

**If you have changed `apps/web/public/sw.js`,** put what you have added below its two new lines. They load the rest from the
API, so deploy the API first, as `deploy.yml` does.

**If you send pushes of your own,** call `push.send(ctx, { to, title, body, url, tag })` in the place of `sendToUsers`. A push
service that you have added to `PUSH_SERVICE_HOSTS` goes into `hosts` of `push.service`.

### Changed

- **An iPhone or iPad says what to do** when the app isn't on its home screen: notifications only work from there.
- **A browser whose push service the server doesn't know** gets a sentence about that.
- **The service worker has a policy of its own in production:** it only runs code from this site and the API.
- **Somebody has up to 50 browsers,** and one more takes the place of the oldest. One that was switched on a moment ago gets its
  first notification after two seconds.
- **`POST /api/push/resubscribe`** answers a refusal as `{ error, message }`. Only the service worker calls it.

### Removed

- From `packages/shared`: `isPushServiceUrl`, `PUSH_SERVICE_HOSTS`, `pushSubscriptionSchema` and `PushNotificationPayload`.
- From `apps/api`: `configurePush`, `createWebPushTransport`, `push-subscription/rest.ts` and `@types/web-push`.
  `notifyNewMessage` is in `services/message/notify.ts`.
- From `apps/web`: `lib/push.ts`, `usePushNotifications` and `useServiceWorker`.

## quickdraw 5.11.0 (2027-01-01)

No migration. An app takes the version with `bunx @fitzzero/quickdraw-codemod@latest upgrade .`.

### Changed

- **An administrator sees and sets every right of a user.** Each service has a menu on the user's admin page: None, Read,
  Moderate or Admin. Rights on other services, such as one that is gone, stand below it and can be removed. A save sends
  only what was changed (`adminSetGrants`, for people and no agents), so it no longer undoes what somebody else has
  changed meanwhile. A stored value that is no level, such as "Owner", never gave a right. It's shown as it is, and goes
  with the first save of any right of that user.
- **The quickdraw-ui app leaves two more things to quickdraw.** `holdAdminServices` says itself why a service gave no
  answer, and asks again (`refresh`). And `editsOf` keeps what somebody has typed while they sign in again, so the page
  about oneself needs no copy of it.

### Fixed

- **The forms of the admin pages keep what was typed.** Their fields are locked while a save runs, which would drop it. An
  emptied field is sent as "nothing", and a number never as 0, or not at all if nothing was in it. And a text with
  several lines keeps them.

## The server, its sign-in and its database come from quickdraw (2026-12-31)

One migration adds an index on the users' addresses in small letters (`users_lower_email_idx`), and no table or column.
People stay signed in.

`apps/api/src/app.ts` says now what the server is, with quickdraw's `defineApp`. Some 1,600 lines that every app had a
copy of are gone, and a fix to them comes with the next version of quickdraw.

**If you have changed one of the files that are gone,** look where that belongs now:

| It was in                                                         | Now                                                                             |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `apps/api/src/index.ts`: a route of your own                      | `routes` in `app.ts`                                                            |
| `index.ts`: something that starts with the server and has to end  | `onStart` of its service, which gives back what ends it                         |
| `index.ts`: a refusal to start                                    | a function in `problems`                                                        |
| `auth/index.ts`: a provider                                       | `signIn.with`                                                                   |
| `auth/users.ts`: what somebody new begins with                    | `signIn.onNewUser`, in the same transaction                                     |
| `auth/config.ts`: more origins                                    | `allowedOrigins`                                                                |
| `mcp-server.ts`: what an agent doesn't get, and tools of your own | `mcp`                                                                           |
| `packages/db/src/client.ts`                                       | `openDatabase` in `packages/db/src/index.ts`. `disconnectPrisma()` is `close()` |

**If you have an MCP client that isn't set up by `.mcp.json`,** let it start `apps/api/dist/mcp-server.js`.
`mcp-bootstrap.js` is gone.

**If your API has another port than 4000 and starts without `BACKEND_PORT` and `PORT`,** set one of them. `.env.infra`
does, and the image of the API has it as `PORT` now. Take over `apps/api/Dockerfile` with this.

### Changed

- **A server that can't start names everything that is wrong,** and not only the first thing. It also refuses a `JWT_SECRET`
  that is too short, an address or a port that is none, wrong numbers for the pool (`DB_POOL_MAX`, `DB_POOL_MIN`), and, outside
  development and tests, one on which nobody could sign in.
- **An address counts however it's written.** Whoever signs in as `Ada@example.com` is the user with `ada@example.com`, and
  new addresses are stored in small letters.
- **No provider's token is ever stored as it is outside development and tests.** Without `ENCRYPTION_KEY`, such a sign-in fails.
- **A server that stops stores its boards first,** as before, and now `boardService` does that itself (`onStart`). It also
  takes the keys of somebody's agents out of the open boards when that person signs out everywhere or is deleted
  (`onDisconnectUser`).
- **In the log, an error is a field of its own** (`error.message`), also where its text stood at the end of the line. Prisma's
  errors no longer show the values of a row.
- **Traces and the MCP server have the name `quickdraw-starter`,** without `-api` and `-mcp`. `OTEL_SERVICE_NAME` gives the
  traces another one.

### Removed

- From `apps/api/src`: `telemetry.ts`, `mcp-bootstrap.ts`, `auth/{index,config,users,sessions,grants,dev-credentials,free-name}.ts`
  and `utils/{error-handler,safe-image-url,validate-request}.ts`. `auth/board-keys.ts` is `services/board/keys.ts`.
- From `packages/db/src`: `client.ts` and `answers.ts`.
- `cookie-parser`, `cors`, `dotenv`, `helmet` and `winston` from the API's dependencies.

## A sign-in leads straight back, on quickdraw 5.10.0 (2026-12-31)

No migration. An app takes the version with `bunx @fitzzero/quickdraw-codemod@latest upgrade .`.

**Take the server's and the web apps' part of this together.** `/auth/callback` is gone from both web apps, and
`successPath` from `createAuthRoutes` in `apps/api/src/auth/index.ts`. A server that still has it sends whoever signs in
without a `returnTo` to a page that isn't there. While the new version rolls out, that can also happen to somebody who is
at a provider right then. They are signed in, and the home page is one press away.

**If you have a page of your own that sends people to sign in,** it goes on as before: it writes its path into
`sessionStorage` as `returnTo`. If you have your own `signInUrl(provider, AUTH_ROUTES)`, give it the page as `returnTo`
(`signInReturnTo` in `apps/web/src/lib/auth.ts`), or it leads home.

### Changed

- **Whoever signs in lands on the page where they were,** with its question and its place on the page (`#last`). No page
  comes in between any more, which is one load less.
- **Whoever comes back to a board or to the list of boards after they have signed in again in another window** finds it
  there again. Until now that took a reload.
- **On the list of boards, the page loads anew when somebody else has signed in,** as all other pages do.
- **The quickdraw-ui app leaves to quickdraw what it did itself:** who is at a page (`whoIsHere`), the ways to sign in
  (`waysToSignIn`), and what somebody may look after (`holdAdminServices`).
- **"Warming up the server" stands there only until the server has said who is here.** It no longer waits for the name.

### Removed

- **The page `/auth/callback`** of both apps (`callback.html` and `app/auth/callback/page.tsx`), and in the quickdraw-ui app
  `session.ts` and `ways.ts`.

## Every input holds a real value, and says what is wrong with it (2026-12-31)

One migration adds the table `inputs`. It's only for an app that kept the quickdraw-ui one. Such an app takes over
`apps/web-experimental` and `apps/browser-tests` together, and writes `"@fitzzero/quickdraw-ui": "^0.6.0"` into the
`package.json` of `apps/api` and `packages/shared` as well.

**Does your server have boards already?** A server with quickdraw-ui 0.5.1 can't read a board that the new one has stored.
So [while both run](DEPLOYMENT.md#a-deploy-while-people-draw), whoever is still at the older one reads that they have to
load the page again.

**If you have pages of your own there** with a field that saves, look at `inputs.ts` and `inputs-screen.ts`. What was a
state for the text, one for "on its way" and one for the refusal can be one line for each field. Nothing asks you to.

### Added

- **The page `/inputs` has every input that there is:** a name, a text of many lines, an e-mail address, a number with −
  and +, a choice, a switch, and two days that wait for a button. Each of them holds a value on the server. It saves by
  itself, says there what the server has against it, waits as long as there's no connection, and follows another window.
  With "Nobody may change them", one sees them as somebody does who may only read. It's in the menu, as "Inputs".
- **`inputsService`** has one row for each person. An agent can change it, too. Its table has a column for each input that
  is planned, so the next ones need no migration.
- **What is wrong with a field, a choice or a switch stands below it,** and its edge is thicker then, and red in every look
  but the bones. A look says nothing about that by itself: the edge has the color of its words for what went wrong.

### Changed

- **The page about oneself saves the name by quickdraw's `editsOf`,** and `me.ts` is gone. A name with nothing in it stays
  in the field, with "Give yourself a name". Until now, the field just closed. As long as nobody has typed in it, it shows
  a new name from elsewhere.
- **`updateUser` says in words what is wrong with a name:** "Give yourself a name", or "Fifty letters at most".
- **quickdraw-ui is at 0.6.0.** Its [changelog](https://github.com/fitzzero/quickdraw-ui/blob/main/CHANGELOG.md) has all
  of it. Each page loads about 4 KB more (packed), a board 9 KB, and the page about oneself 10 KB.
- **The build knows which pages the standard app doesn't have.** From one of those, "Standard app" leads to its home page,
  and no page has to say so itself.
- **A drawing with a table is data in a finished build, too.** So is one with a choice, and it brings along only the 2 KB
  that a choice needs.

## Whoever comes back to their board gets in, and two accounts can't take all the room (2026-12-31)

No migration.

### Fixed

- **Whoever comes back to a board gets in sooner than somebody who opens one more.** When a page lost its connection
  during a deploy and the new server had no room, it waited there with what it hadn't sent, and could lose that. Now a
  quarter more is there for it, the one in which people already draw on. A page tells `enter` with `at` that it comes back.
- **Two accounts together can no longer keep everybody else from opening a board.** They leave an eighth of the memory for
  open boards to all others.
  <!-- ── quickdraw-game:start ── -->
- **All guests together count as one account there,** and they open no board in the last quarter.
  <!-- ── quickdraw-game:end ── -->

## The game runs beside the page's hooks, on quickdraw 5.8.0 (2026-12-31)

No migration. An app takes the version with
`bunx @fitzzero/quickdraw-codemod@latest upgrade .`, and the rest as it likes.

**To take the audit over,** make `"audit"` in the root `package.json` `quickdraw-audit`, and delete `scripts/audit.mjs` and
`apps/api/src/__tests__/audit.test.ts`. The advisories that you ignore stay in `auditIgnore`. In `docs/template-chassis.md`,
take the script out of the command and the table.

### Changed

- **The game no longer renders React for each tick of a party.** Both of its transports (`apps/web/src/game/wire/`) use the
  page's own connection through `useQuickdraw().live`: `holdStream` for the world, `onEvent` for deaths, joins and leaves,
  `channelOf` for the input. A client that lost track of the world asks with the stream's `refresh()`.
- **`bun run audit` is `quickdraw-audit`,** the command that CI runs too. It comes with `@fitzzero/quickdraw-lint`.
- **Input is dropped only on a real backlog** (64 packets or 32 KiB waiting), and no longer when two messages go out at once.
  The bench's bots do the same.

### Removed

- **`PartyWire.tsx`,** the component between a party's feeds and the game.
- **The game's own protocol frames,** and the exception from lint's `no-raw-socket` for `apps/web/src/game/wire/`.
- **`scripts/audit.mjs`** and its test, and `isGamePlayerMeta` of `@project/shared`, which only those frames needed.

## A board says that the server has no room only when that's so (2026-12-31)

No migration.

### Fixed

- **Whoever sends very much at once** no longer reads that the server has no room and that it helps to close another
  board. When over a million letters of one person's strokes wait, the page just waits, and all of it goes out by itself.
  The error has `isOnlyYours` in its data then, beside `hasNoRoom`, so a page from before still sends the stroke again.

## The old names of messages and documents are gone (2026-12-31)

No migration. **If your app took over the new names** (`text`, `authorId`, `author`), take this only once the release that
has both is live. Otherwise a page that was open before the deploy reads names that are no longer there.

### Removed

- **A message has only `text`, `authorId` and `author` now,** and a document only `text`. The server no longer sends
  `content`, `userId` and `user` beside them in a chat's messages, and no longer takes `content` for `text`. So a message
  is shorter on its way again.
- **An agent that still says `content`** gets an error when it posts a message. A document is stored without its text,
  and without an error.

## The deploy to Cloudflare knows its app (2026-12-31)

No migration. An app on Cloudflare takes over `apps/web-cloudflare/scripts/`, and in `deploy.yml` the look at
`/cdn-cgi/trace`. Has its Worker a second address already, such as `www`? Then take that route away before the next deploy,
and add it again afterwards. Later deploys keep it.

### Fixed

- **Two apps with one Worker name no longer write over each other at two domains.** Each deploy writes the site's address
  into its version, and stops when the live one belongs to another. Until now it only looked at the site's own domain.
- **One app can have two addresses at its domain.** The deploy stopped at the second one's route.
- **An old host that answers everything with its first page** no longer passes for Cloudflare in the look at production.

## The checks on GitHub are quickdraw's (2026-12-31)

No migration. `ci.yml` and `advisories.yml` only call quickdraw's own workflows now, so a fix to a check reaches every app
by itself.

**To take it over,** wait until quickdraw's `main` has `app-ci.yml`. Then:

- Copy both files, and call the workflows at `@main`: only the template calls them at `@dev`. A job that only your app has
  stays in `ci.yml`, beside `ci`.
- Move the advisories that you ignore from `scripts/audit.mjs` to `auditIgnore` in the root `package.json`, and take the new
  `scripts/audit.mjs`.
- Take `vitest` out of the root `package.json`. Only the old `ci.yml` used it there, so `knip` fails on it now.
- **Does your branch protection require checks by name?** Each has `ci / ` in front now: `ci / build`, `ci / browser-tests`.

### Changed

- **The checks are the same as before.** The workflow looks by itself for what an app has, so one without a part needs no
  setting.
- **`bun run audit` and CI read one list,** `auditIgnore` in `package.json`. `strip-game.mjs` takes the Discord SDK's entry
  out of it.

## Old sign-ins are cleared away in small steps (2026-12-31)

No migration. An app that was made before takes over `deleteExpiredSessions` in `apps/api/src/auth/sessions.ts`.

### Fixed

- **The hourly clean-up of old sign-ins gets done, however many there are.** It deletes 1,000 at a time now. In one
  statement, the database stopped it after 21 seconds and undid all of it, each hour anew.

## quickdraw finds a write whose answer got lost (2026-12-31)

No migration. `@fitzzero/quickdraw-core`, `-lint` and `-skills` are 5.7.1 now, and two workarounds are gone.

**If your app looks for a lost write itself,** as `postMessage` did with `tellOf`, delete that. Let the error go on to the
caller. **If it asks for a refused list again after a while,** as `LiveChat` did, delete that, too.

### Changed

- **When the database's answer to a write gets lost, the server looks for it by itself.** Once it's stored, every open page
  gets it. Until now that was only so for a message.
- **Whoever is taken out of a chat while that answer gets lost is out at once.** They went on reading until their page
  connected anew.
- **A list that the server refuses just as the line is back is asked for again by quickdraw,** also in the quickdraw-ui app.
- **A browser test that presses "Try again" can lose a race with that.** Such tests call `api.failRows("when asked")` or
  `api.failLists("when asked")` now. Then quickdraw waits, and only the button asks again.

## The home page stands free, and its tree is a body (2026-12-30)

No migration. All of it is only for an app that has the quickdraw-ui one. Such an app takes over
`apps/web-experimental` and `apps/browser-tests` together.

**If your app has a logo of its own,** change one line at the top of `src/pages/home-sketches.ts`. Then your logo stands
above the name again, and you can delete `src/tree` and `tests/tree-here.spec.ts`.

**If you have a look of your own,** the compiler asks for two things. `tree` has the colors of the tree, as in `office.ts`
(all in one color) or `book.ts` (with a shadow). `way` is the job of a link in the new bar. The job `light` is gone.

### Changed

- **The home page has no menu beside it any more.** A bar at its top has the logo, the name, all pages, and at its end
  "Sign In" or one's own face, the switch to the standard app, and GitHub. It stays when one reads on. On a phone, the
  pages are behind "Open menu", as before. All other pages keep their menu.
- **The first screen takes most of the window,** and the cards have more room: three beside each other on a desk.
- **A tree stands there, half leaves and half wires.** It leans a little to the mouse, breathes, and light runs through
  its wires. Each look has its own: of light in Quickdraw, with a shadow in Day and Book, in one blue in Office, and
  drawn in thin lines in the bones. Before its script, on paper and without a graphics card, a plain one stands there.
- **It costs nothing where nobody sees it.** It rests out of sight, and whoever wants less motion has it standing still.
  On a slow device it has 30 pictures a second, and where that is still too much, it stands still.
- **A little light goes with the mouse** on the home page, in Quickdraw and in Day.
- **What this weighs,** packed, in Quickdraw, and with all that draws a page. Of what is new, 20 KB are quickdraw-ui's code
  for whatever an app draws by itself, and 5 KB are the leaves. Whoever opens a chat loads none of it:

  | Page          | Its scripts were | They are       | Its HTML was | It is   |
  | ------------- | ---------------- | -------------- | ------------ | ------- |
  | the home page | 186.7 KB in 29   | 214.1 KB in 32 | 17.9 KB      | 18.8 KB |
  | the chats     | 181.3 KB in 31   | 182.0 KB in 32 | 10.9 KB      | 11.0 KB |
  | a chat        | 193.0 KB in 34   | 193.8 KB in 35 | 15.5 KB      | 15.6 KB |

- **On a slow phone, one sees the page as soon as before,** and the first press works 0.07 seconds later.

## Another look comes as a wave (2026-12-30)

No migration. All of it is only for an app that has the quickdraw-ui one. Such an app takes over
`apps/web-experimental` and `apps/browser-tests` together.

### Changed

- **Another look spreads over the page from where somebody has pressed,** in 0.9 seconds. With the keyboard, it comes
  from the button. The switch for the night and the light of the device change all of the page at the same time, as
  before. Whoever wants less motion has the new look at once. From the bones and to them, the page changes at once, too.
- **A browser test that measures a page after another look waits for the end of that** (`hasArrived` in `look-steps.ts`).

## The quickdraw-ui app goes from page to page with quickdraw-ui's own router (2026-12-30)

No migration. All of it is only for an app that has the quickdraw-ui one. Such an app takes over
`apps/web-experimental` and `apps/browser-tests` together, and writes `"@fitzzero/quickdraw-ui": "^0.5.1"` into the
`package.json` of `apps/api` and `packages/shared` as well. **If you have pages of your own there,** each of them
changes like this. `chats-screen.ts` is a short example, and quickdraw-ui's `docs/pages.md` says more:

| It was                                                 | It is                                                                                                     |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| an entry in `addresses.ts`                             | a line in the table in `pages.ts`                                                                         |
| `title` in there                                       | `tab` in the page itself                                                                                  |
| `export const mine: Code`, with `look` and `open(…)`   | `export default` a page with `tab`, `skin`, `start`, `follow` and `show`, and `export { look }` beside it |
| `isPrivate: true`                                      | the first line of `show`: `if (now.who === "nobody") return signedOut(now);`                              |
| `readsQuestion: true`                                  | what the page reads there stands in its address, such as `"/auth/login?error"`                            |
| `state.around`                                         | all of it is in what `show` gets, and `here` says where somebody is and how wide the window is            |
| `around.isPhone` and `around.across`                   | `isPhone(now)` and `across(now)`                                                                          |
| `frame.set({ open: … })`                               | `open` is in the page's own state: `set(() => ({ open: … }))`                                             |
| `frame.set({ chat: … })`                               | `onDesk({ ...now, chat: … }, frame, set)`                                                                 |
| `go("/chats/…")`                                       | `app.go("/chats/[chatId]", { chatId })`                                                                   |
| `import { frame } from "./frame-drawing"` in a drawing | the same from `"./frame-parts"`                                                                           |

### Changed

- **One table says which page stands at which address** (`src/pages/pages.ts`), and a page is one object with all that
  it shows and listens to. All else about going there is quickdraw-ui's: links, Back and forward, where one was on
  a page, what one had typed, and code that comes late or never. So `go.ts`, `places.ts`, `addresses.ts` and
  `stage.ts` are gone.
- **A page is a bit lighter, and asks for far fewer files,** although quickdraw-ui does more by now. Packed, and with
  the scripts of its look:

  | Page          | Its scripts were | They are       | Its HTML was | It is   |
  | ------------- | ---------------- | -------------- | ------------ | ------- |
  | the home page | 152.1 KB in 42   | 150.2 KB in 24 | 19.7 KB      | 17.9 KB |
  | the chats     | 145.5 KB in 44   | 144.5 KB in 26 | 12.5 KB      | 10.9 KB |
  | a chat        | 156.2 KB in 47   | 155.6 KB in 29 | 18.4 KB      | 15.6 KB |

- **In a finished build, a drawing is data.** So a phone doesn't look for mistakes in it whenever a page begins. That
  holds for each file whose name ends with `-drawing.ts`, and nothing else may stand in there.
- **The browser's tab says "Sign In Required"** when that's what one sees on a page. Until now it had the title that
  the page has for whoever is signed in.
- **"Reconnecting…" also stands there when the next page only takes long.** It comes after a second.

### Fixed

- **Whoever has to sign in again finds their page as they have left it,** with what they had typed. For that, they sign
  in again in another window, or in the standard app, and come back to this one. Until now it stayed at "Sign In
  Required" until somebody loaded it again. When somebody else signs in there, the page loads anew.
- **Whoever has pressed something before the page's script came gets that first,** also when the server has said by then
  that they have to sign in.

## A message has a text and an author, a document has a text (2026-12-30)

No migration: the code has other names, and the database keeps its columns `content` and `user_id`. An app that was made
before can leave its names as they are. **If it takes the new ones over,** it takes all of this together:
`packages/db/prisma/schema.prisma` and `packages/db/src/demo.ts`, `packages/shared/src/contracts`, the four services
`message`, `document`, `push-subscription` and `user`, both web apps and their tests. Then it runs
`bun run db:generate`. **If it keeps its own** but takes over `apps/web-experimental` or `apps/browser-tests`, it puts
the old names back in `pages/chat.ts` and in the browser tests.

**An app with several servers behind Redis** brings the server in one release and the pages in the next. Until the older
servers are gone, they send rows with only the old names to everybody.

### Changed

- **A message's `content` is its `text`, its `userId` is its `authorId`, and its `user` is its `author`.** A document's
  `content` is its `text`, too. schema.org has these names, and they say more than ours did. All others were looked up
  there as well, and stay.
- **For one release, both names are there.** A page or an agent from before the deploy still says `content`, and still
  reads `content`, `userId` and `user` in a chat's messages. So a message is up to twice as long on its way until the
  next release. `git grep "old names:"` finds everything that goes then.
- **In the admin screens,** two columns have another heading: "Author Id" and "Text". A page of them that was open
  before the deploy has to be loaded again before one can correct a message or a document.

### Added

- **More fields say what they hold,** in `docs/api` and to agents: that a message is shown as it was typed, without
  Markdown, for example.
- **A rule says how the next field gets its name,** in `.claude/rules/database-patterns.md`.

## The quickdraw-ui app runs only its own scripts (2026-12-30)

No migration. All of it is only for an app that has the quickdraw-ui one. Such an app takes over
`apps/web-experimental` and `apps/browser-tests` together. **If your pages get something from elsewhere,** such as a
script that counts visits, a font or a picture over plain http, name its address in
`apps/web-experimental/scripts/policy.ts`. A sound, a video or a frame needs a line there, too, also from your own
site. Otherwise the browser refuses it from now on.

### Added

- **Each page tells the browser which scripts are its own, and the browser refuses all others.** It's a Content
  Security Policy in the page's own HTML. So every server sends it, Next.js, Cloudflare and `bun run dev`, and nothing
  has to agree with `next.config.mjs`. The build writes it, and names the scripts in the HTML by what is in them. The
  standard app's policy still only reports.
- **A page only connects to its own site and to its API.**
- **A browser test fails when a page is refused something,** and says which page asked for what. Another one puts
  scripts into every page by force, and none of them runs.

### Changed

- **Code in an attribute never runs on these pages,** such as `onclick="…"`. Ours had some for a file that doesn't come
  during a deploy, and the page listens for that itself now.
- **The scripts in the HTML have no spaces and no remarks in a finished build.** So most pages are a bit lighter than
  before, although each has its policy now.

### Fixed

- **The words at the end of a sign-in are as large as somebody has set them,** as on all other pages.

## A second person with the same name can sign in, too (2026-12-30)

No migration, but every app that was made before has this fault, and takes over `users.ts`, `guest.ts` and the new
`free-name.ts` in `apps/api/src/auth`. An app without the game has no `guest.ts` and needs only the other two.

### Fixed

- **Whoever has the same name as somebody else can sign in.** Names are unique, and a new account took the name that
  Google, Discord or GitHub says. So the second Alex got an error each time and never came in. Now they are
  "Alex#4821" for the beginning, as guests were already, and can change that.
- **Somebody new who signs in twice in the same moment,** such as in two tabs, comes in with both. Until now one of
  the two failed.

### Changed

- **A guest's name is tried five times** and no longer three, because guests and accounts share one function for it.

## A page loads far less before it works (2026-12-30)

No migration. An app that was made before runs `bunx @fitzzero/quickdraw-codemod@latest upgrade .`, which takes
quickdraw-core 5.5.0. Then it takes over `tsup.config.ts` and `src/browser-build.test.ts` in `packages/shared`, and
deletes `zod-browser.ts`, `zod-browser-plugin.ts` and `zod-browser.test.ts` there. An app that has the quickdraw-ui one
also takes over `apps/web-experimental` and `apps/browser-tests` together, and writes
`"@fitzzero/quickdraw-ui": "^0.5.0"` into the `package.json` of `apps/api` and `packages/shared` as well.

### Changed

- **A page of the quickdraw-ui app loads a quarter less before it works.** On a slow phone, one can press something a
  quarter of a second earlier. These are its scripts, packed:

  | Page          | It was | It is  | And comes behind it |
  | ------------- | ------ | ------ | ------------------- |
  | the home page | 214 KB | 156 KB | 27 KB               |
  | a chat        | 214 KB | 160 KB | 27 KB               |
  | the library   | 227 KB | 163 KB | nothing             |
  | a board       | 423 KB | 378 KB | 14 KB               |

- **What draws a page comes behind it,** since quickdraw-ui 0.5.0. Until then the browser shows the page as HTML, and all
  of it works. When it never comes, the page stays like that, and the console says so in one line. A service worker of
  yours that keeps files has to take all of `/_ui/chunks/`, because the HTML doesn't name these.
- **A page gets of a contract only what the client reads,** in both apps. Its `fields` are empty there, and a `describe`
  or an event's `payload` is `undefined`. A schema throws there, as before. The server, the tests and the API's docs
  have all of it. One line in `packages/shared/tsup.config.ts` does that, and this template's own stand-in for zod goes.
- **A page of the quickdraw-ui app loads only the functions of quickdraw-core that it uses.** For that, the code names
  them: an `import * as` from `client/core` brings all of core along.
- **`ui:update` runs all browser tests of that app on a desk,** and takes some minutes. It leaves `node_modules` to the
  bun that has made it. With another version, the API found no line to its database any more.
- **A browser test that compares pictures waits until quickdraw-ui draws** (`isDrawing` in `pages-steps.ts`). The browser
  puts letters a little differently.
- **The browser tests start half as many browsers as a container has cores.** Until now it was half of the machine's,
  which is too many for a small container on a large machine.

## A database that goes silent stops nobody for ever (2026-12-30)

No migration, but PostgreSQL has to be 12 or later. An app that was made before takes over `client.ts`,
`answers.ts`, `index.ts` and `testing.ts` in `packages/db/src`, and `postMessage`. It also takes over `seed.ts` there,
for its ten minutes, and the check of `DB_QUERY_TIMEOUT_MS` in `apps/api/src/index.ts`.

### Added

- **`DB_QUERY_TIMEOUT_MS`:** a query ends after 20 seconds, or after as long as this says. Until now it waited
  for as long as the line to the database was silent, and only a restart helped. The API refuses to boot with a
  value that it can't read.

### Changed

- **A query that takes longer than 20 seconds fails,** also when the database is well. The seed has ten minutes for
  each, and migrations have no limit. The database stops such a query, too.
- **A write without an answer says `TIMEOUT`,** and no longer `INTERNAL`, because it may be stored. A page then
  looks before it says that something failed. What was never sent, and a read whose line breaks, keep their error.

### Fixed

- **A message that was stored without an answer reaches the others in the chat.** Until now they only saw it with
  their next load.

## The picture below a shared link is a file (2026-12-30)

No migration. An app that was made before takes over `apps/web/src/lib/site.ts` with `layout.tsx`, and deletes
`apps/web/src/app/opengraph-image.tsx`. **To keep your app's name in the picture,** first save `/opengraph-image` of
the running app, and then put that file in the place of the new `apps/web/public/shared-link.png`. An app that has the
quickdraw-ui one takes over `apps/web-experimental` with it, and one on Cloudflare `apps/web-cloudflare`. The line
about the picture in `.github/workflows/ci.yml` has another address, too.

### Changed

- **The picture below a link to the site is `apps/web/public/shared-link.png`,** with the logo and without words.
  Until now Next.js drew one with the app's name for whoever asked. Other sites keep a picture for weeks by its
  address, so a new one best gets a new name (`SITE_PICTURE` in `site.ts`).
- **The quickdraw-ui app says how large that picture is,** as the standard one always did.
- **What the quickdraw-ui app takes from the standard one stands in one place:** `src/from-standard`, and
  `scripts/standard.ts` for its scripts. A test says when something goes past them.
- **The web app on Cloudflare is smaller,** because nothing in it draws pictures any more.
- **The tests of the browser's build of `packages/shared` are in that package,** and no longer in the standard app.

## Whoever signs in is back in the quickdraw-ui app at once (2026-12-30)

No migration. An app that has the quickdraw-ui one takes over `apps/web-experimental` and the line about
`keptAt` in `headers()` of `apps/web/next.config.mjs` together.

### Changed

- **`/auth/callback` is a small file of the quickdraw-ui app's own** (`apps/web-experimental/callback.html`). Every
  sign-in comes back there, and it goes on to the page where one was before anything else loads. Until now that was
  a page of the standard app, which loaded Next.js and React for it. Whoever has chosen the standard app still gets
  that page, and so does a project that was made with `--standard-only`.

### Fixed

- **One can sign in to the quickdraw-ui app with a browser that keeps nothing for a page.** The last step broke
  there, and now it leads to the home page.

## quickdraw-ui comes from npm, and letters are as large as somebody has set them (2026-12-30)

No migration. All of it is only for an app that has the quickdraw-ui one. Such an app takes over
`apps/web-experimental`, `apps/browser-tests`, `apps/api/tsup.config.ts`, `packages/shared/src/board-wire.ts` and
`.github/dependabot.yml`, and writes `"@fitzzero/quickdraw-ui": "^0.4.1"` into the `package.json` of `apps/api` and
`packages/shared` as well. A server with it can stand beside one with the version before during a deploy.

### Added

- **All letters are as large as somebody has set them** in their browser or on their iPhone, from the first picture
  of a page on. Boxes grow with their words, and a row without room for them goes on in the next line. Until now,
  such a setting changed nothing. A board's own bars stay as they are.
- **Whoever can't see a page hears what comes by itself:** what others write in a chat, and notes such as
  "Reconnecting…". If you have written something that reads those out, take it away, or one hears them twice.
- **One can have a page translated by the browser,** and sees the translation.
- **Patches of quickdraw-ui come with Dependabot's monthly pull request,** in all three packages at once.

### Changed

- **quickdraw-ui is at 0.4.1, and comes from npm** as any other package. Until now it was a commit on GitHub, as
  TypeScript, with a few lines around it for that. Its
  [changelog](https://github.com/fitzzero/quickdraw-ui/blob/main/CHANGELOG.md) has "What to change in your app" for
  0.4.0. For example, a test finds the gray places of a page only with `includeHidden`, because nobody hears them.
- **`bun run --cwd apps/web-experimental ui:update` takes the newest version,** or the one that you name behind it. A
  commit, a branch or a pull request goes on working, for something that has no version yet.
- **A board has the light that somebody has chosen for their pages,** by day or at night, and so has all that opens
  there. Until now it always was as the device says.
- **Each page loads about 8 KB more** (packed), and a board 9 KB.

### Fixed

- **Whoever types something and then presses a button, both before a page's script has come, keeps both.** The words
  were gone.
- **While you develop, an open page doesn't get a file that your editor has only begun to write.** On a busy computer,
  it could say for a moment that something is missing in the code.

## Open boards never use up the server (2026-12-30)

No migration. All of it is only for an app that has the quickdraw-ui one. Such an app takes over
`apps/web-experimental`, `apps/browser-tests`, `apps/api/src/services/board` with its tests in
`apps/api/src/__tests__`, `packages/shared/src/board-wire.ts`, `packages/shared/src/contracts/board.ts`, and
what `packages/shared/src/contracts/index.ts` names of it.

### Added

- **All open boards together have a third of the server's heap.** With 512 MB for the API, that's room for about
  55 boards like this app's own pages, or 320 small ones. `DEPLOYMENT.md` says how many it is with more, and
  what to do for that ("How many boards have room"). When all of it is in use, those boards make room that
  nobody is at. After that, whoever wants to open one more waits. Their page says so, and goes on by itself.
- **One person alone never gets all of it.** Whoever has more than a quarter waits as soon as only a quarter is
  left, also with what they draw or put somewhere else. It stays on their page meanwhile and arrives later. Nobody
  else notices anything. Two accounts together can have all of it. Then nobody opens another board until one of the
  two closes some.
- **A single board only gets so large.** Its row has 5 million letters at most. In memory it takes about 50 MB
  at most, or half of what all have together, if that's less. Whoever wants more reads why it doesn't go, and can
  still take something away. A small stroke only needs room beside what stands on the board.
- **The server counts all that an open board keeps in memory:** the drawing, its last 400 strokes with all that takes
  them back, what was refused, and the threads. A test compares that with what Node 24 really needs for it
  (`weight.test.ts`).
- **A page that closes tells the server,** so its board can soon make room for another one. When a page has only
  lost its line, it has ten minutes to come back, and its board stays open for it.

### Changed

- **While the server has no room,** `enter`, `stroke`, `say` and what an agent draws or says are refused with
  CONFLICT and `hasNoRoom` in the error's data (`isNoRoom` in `@project/shared`). Nothing was done then, and
  the same call goes through later. `BoardWire` takes care of that for a page.
- **A stroke that takes back one which the board doesn't know any more** can only be as large as any other. But the
  board knows the last 100 strokes that have taken away a lot, and what a page wants to take back, however much the
  others draw meanwhile.
- **`createBoards` takes the memory for open boards as well** (`memory`, in bytes), for tests with little of it.
- **During a deploy, something that waits for room can get lost:** when others draw more than 400 strokes on the same
  board at the older server meanwhile. The page says so (`DEPLOYMENT.md`, "A deploy while people draw").

## quickdraw-core 5.4.0, and a dozen workarounds less (2026-12-30)

No migration. An app that was made before runs `bunx @fitzzero/quickdraw-codemod@latest upgrade .`, and its own
workarounds go on working. Whatever it has of the ones below can go, one after another. Only an app that has the
quickdraw-ui one takes over `apps/web-experimental`, `packages/shared/src/board-wire.ts` and
`packages/shared/src/contracts` together.

### Changed

- **quickdraw-core does by itself what this template had to work around.** Whoever reads the code sees core's own
  way now:

  | What it's about                     | It was                                    | It is                               |
  | ----------------------------------- | ----------------------------------------- | ----------------------------------- |
  | a text as the answer of an MCP tool | `plainText()`                             | core sends the text                 |
  | the demo sign-in behind a preview   | `stayingAtTheirHost`                      | core stays at the address           |
  | a stream that is only for people    | a check of the principal's `kind`         | `kinds: ["user"]`                   |
  | a method that waits on purpose      | `withoutWaits`, a filter for the log      | `slowMs` on the method              |
  | "Try again" of one row              | `lib/reload.ts` loaded the page           | `refresh()` of the row              |
  | a message on its way, or refused    | `outbox.ts`                               | `mutationOf`, and the list says it  |
  | a new name, until the server has it | `renamed` beside the row                  | `mutationOf`                        |
  | a hand at a board                   | `qd:ch` on the socket                     | `channelOf`                         |
  | an event without React              | `events.on`, and a check of what has come | `onEvent`, with the contract's type |

- **In the quickdraw-ui app, a message says "Checking…" when the line drops before the answer,** as in the
  standard one, and then what has become of it. Until now it said "Not sent" at once, also when the server had it.
- **A new name of one's own shows at once in the quickdraw-ui app,** and the old one again when somebody else has
  that name.
- **Each page of the quickdraw-ui app loads about 4 KB more** (packed). 3 KB of that come with quickdraw-core
  itself.
- **The game still speaks the protocol itself.** What core has for it takes a connection of its own, and the one
  of a React page belongs to the page.

### Fixed

- **"Try again" leaves the rest of the page as it is,** in the standard app at a chat, at one's profile, at one's
  account, and at somebody's rights in the admin. Until now the whole page loaded, and what one had typed was gone.
- **The log warns again of an agent's `wait` that hangs.** The filter kept all of its warnings out.
- **A chat in the quickdraw-ui app hears the news again after three seconds** when the server refuses its messages
  just as the line comes back, for example in the middle of a restart. That took about five minutes.

## The web app runs on Cloudflare, if you like (2026-12-29)

No migration, and nothing changes for an app that deploys as before. To have the choice, take over:

- `apps/web-cloudflare`, and `cloudflare.config.ts`, `cloudflare-setup.ts` and `run.ts` in `apps/browser-tests`;
- the jobs `deploy-web-cloudflare` and `look` of `deploy.yml`, the job `cloudflare` of `ci.yml`, and
  `scripts/deploy-places.sh`;
- the scripts `build:cloudflare` and `test:cloudflare`, and the `terser` override, in `package.json`;
- the lines about it in `.gitignore`, `.dockerignore`, `.oxlintrc.json` and `knip.json`.

### Added

- **`DEPLOY_WEB=cloudflare` brings the web app to Cloudflare,** beside `cloud-run`. It has the same pages at the
  same addresses, and the API stays where it is. The pages come from a place close to whoever opens them, and no
  server has to start first. `DEPLOYMENT.md` has all of it: "The web app on Cloudflare".
- **The first deploy takes no address away from anybody.** Each version has an address of its own, where one can
  look at it. Visitors only get it once the site's DNS record goes through Cloudflare, and the way back is the
  same switch.
- **The workflow says in words which right a token lacks,** before it builds anything. Cloudflare itself only
  says "Authentication error".
- **CI tries it in the server that Cloudflare uses:** every page and file, and the browser tests about what a server
  says. The same on your computer: `bun run test:cloudflare`.

### Changed

- **`served.ts` takes "public, max-age=0, must-revalidate" for a file that nobody keeps,** as Cloudflare says it.

## The template is called quickdraw-starter (2026-12-29)

No migration, and an app that was made before doesn't have to change anything: GitHub leads the old address,
`fitzzero/quickdraw-chat`, to the new one. To compare with the new one, run
`git remote set-url template https://github.com/fitzzero/quickdraw-starter.git`.

### Changed

- **One name for it,** on GitHub, in the code and in the docs.
- **Its MCP server is called `quickdraw-starter`, too.** In a clone of the template itself, Claude Code asks once
  more whether it may use it. Whoever has allowed single tools of it allows them again.
- **Its traces are filed under `quickdraw-starter-api`,** unless `OTEL_SERVICE_NAME` says something else.
- **What is kept under the old name still has it:** the databases on a developer's machine (`quickdraw_chat`,
  `quickdraw_chat_shadow` and `quickdraw_chat_test`), and the template's own deploys.
- **A new app has neither of the two names.** `init-fork.sh` replaces both. In a clone from the old address, it
  no longer takes the template's repository for the app's own. And `scripts/left-behind.mjs` finds a name also
  as a part of a longer one, such as `…-api` or `…_test`.

## The next quickdraw-ui, and a deploy never harms a board (2026-12-29)

No migration. All of it is only for an app that has the quickdraw-ui one. Such an app takes over
`apps/web-experimental`, `apps/browser-tests`, `apps/api/src/services/board` with its tests in
`apps/api/src/__tests__`, `packages/shared/src/board-wire.ts`, `packages/shared/src/contracts/board.ts`,
and the commit of quickdraw-ui in all three `package.json`.

**Do you have boards on a server already? Then stop it before the first one with this version starts, and
keep a copy of the boards.** An older server takes out every box that has an arrow or curly quotes in its
name. `DEPLOYMENT.md` has the steps ("A deploy while people draw").

### Added

- **A board that a newer version has drawn stays as it is.** During a deploy, two versions of the app can have
  the same board open. When the newer one has drawn something that the older one can't read, the older one
  never writes that board again, and takes nothing for it. Until now it would have stored the board without
  what it can't read. Its pages say that a newer version has drawn the board. What somebody has drawn there
  waits on the page and goes to the newer server. An agent is told to call again in a minute. Something can
  only get lost when both draw on the same board within five seconds: `DEPLOYMENT.md` says what.
- **What nobody can read of a stored board stays with it,** for example after somebody has changed its row by
  hand, and the log says which line it is.
- **`DEPLOYMENT.md` says what happens to boards during a deploy,** and what to do once before this version.
- **`bun run --cwd apps/web-experimental ui:update` takes a commit or a tag as well,** and runs the tests about
  boards. Until now it took the newest one, whatever stood behind it.

### Changed

- **quickdraw-ui is at 0.3.0 (2026.12.3).** Some of its names are others now, and what the app borrows from the
  inside of a board comes from `/unstable`. If you have written code with it, begin with "What to change in
  your app" in [its changelog](https://github.com/fitzzero/quickdraw-ui/blob/main/CHANGELOG.md). It also has
  what is new and what this app doesn't use yet, such as charts, scenes in space, and a walk through a drawing.
- **quickdraw-ui says how large a board gets, and how long a stroke may take.** The app has no limits of its own
  for that any more. The 500,000 letters of a board count its remarks as well now, which had 2 million. One
  that has more already stays as it is, and only gets no larger.
- **An open board takes about 2 MB of the server's memory,** and a full one 10 to 30 or more. That was up to
  10 MB, and many times that for large pages. Neither the memory nor the length of a board's row has a limit
  yet.
- **The first stroke after a rest asks the database once more,** because another server can have drawn on the
  board meanwhile.
- **Each page loads about 10 KB more** (packed), and a board 23 KB more.

### Fixed

- **A name comes back as it was written,** also with an arrow or curly quotes in it, such as "Checkout → Paid".
  After a restart of the server, such a box was gone.
- **One undo brings back a whole page,** also one with 2,000 boxes and as many arrows. The server refused that.
- **A stroke that is too long doesn't cut the connection any more.** The page sent it again each time that it was
  back, and nothing else went out. Now it says that this is too much in one go.
- **A page goes on when somebody else types in a box that its stroke touches.** It could wait for good.

## A change shows by itself while one develops (2026-12-29)

No migration. All of it is only for an app that has the quickdraw-ui one. Such an app takes over
`apps/web-experimental`, `apps/web/next.config.mjs`, `scripts/strip-experimental.mjs`, `knip.json`, and
`develop-steps.ts` and `tests/develop-here.spec.ts` in `apps/browser-tests`. If it has screens of its own,
have a look at what they keep in their state: see "While one develops" in
`.claude/rules/web-experimental.md`.

### Added

- **While `bun run dev` runs, a change in the quickdraw-ui app is on the open page by itself.** For a word in a
  drawing, a color in a look and a line in a screen, that takes about a quarter of a second. Before, every
  change wrote every page in all looks anew, which took some seconds, and then one had to load the page.
- **Nothing that was open is lost.** The text in a field, an open dialog or menu, and the place in a long chat
  are still there. Where the change needs a new page, such as one in the frame of all pages, the page loads
  by itself and goes on from there.
- **A mistake in the code stands on the page,** in one line with the file and the line. The page goes on showing
  what was there.
- **All of that also works at another address,** on a phone in the same network or in a preview.

### Changed

- **`bun run dev` makes this app's files in memory,** each when a browser asks for it (`scripts/dev.ts`). It
  listens 10,000 above the web server's port, so mostly at 13000, where only your own computer reaches it.
  `apps/web/public/_ui` is only for a finished build, and `scripts/build.ts` has no `--watch` any more.
- **A finished build has nothing of all this in it,** and `scripts/served.ts` says so.

## The web app runs on Cloud Run beside the API, and only what you switch on deploys (2026-12-29)

No migration. Every app that deploys with `.github/workflows/deploy.yml` takes over that file,
`scripts/deploy-places.sh`, `scripts/deploy-addresses.sh` and their test
(`apps/api/src/__tests__/deploy.test.ts`).

**After you took this over, nothing deploys until you set two repository variables:** `DEPLOY_API` and
`DEPLOY_WEB`, each to `cloud-run`. For the web app that's a new service, so its domain has to lead there:
`DEPLOYMENT.md`, "Custom domains". An app whose web runs on Vercel and stays there keeps its old `deploy-web` job and
`apps/web/vercel.json`, and builds with `NEXT_PUBLIC_SITE_URL` set: `site.ts` no longer reads Vercel's own variable.

### Added

- **The web app's image goes to Cloud Run,** as the API's does. It is built with `API_URL` and `CLIENT_URL` from
  `apps/api/env.cloudrun.yaml`, and the deploy stops while one of them is missing or a placeholder.
- **The deploy looks at production in the end:** each page of both web apps with all of its scripts. That's only for
  an app that has the quickdraw-ui one.
- **`pm2.config.cjs` has production as well,** from `.env.prod`, for a server of one's own that fetches `main`.
- **`DEPLOYMENT.md` says how to go back to the version before.**

### Changed

- **The web app goes live after the API,** and not at all when the API's deploy or a migration has failed. It was
  live some minutes before, and asked the old API for what only the new one has.
- **A new app's first push deploys nothing, and is green.** The run's summary says what switches a deploy on.

### Removed

- **Everything for Vercel:** `apps/web/vercel.json`, the job, its three secrets and its variable in `site.ts`.

### Fixed

- **A shared link has its picture in production.** Its address said `http://localhost:3000`.

## The admin's home runs on quickdraw-ui (2026-12-29)

No migration. It's only for an app that has the quickdraw-ui one. Such an app takes over
`apps/web-experimental`, `apps/browser-tests`, `scripts/strip-experimental.mjs` and
`ExperimentalSwitch.test.tsx`.

### Added

- **`/admin` is a page of the quickdraw-ui app, too:** one card for each service that somebody may look after, in
  all five looks. The menu has the services there in the place of the pages, and "Back to App" at its lower end.
- **It follows somebody's rights while it's open.** The first right lets them in at once, and without any they read
  "Access Denied". With only one service, one goes straight to that.

### Changed

- **"Admin" in the menu at one's own name leads there,** and no longer to the standard app. The tables behind the
  cards, at `/admin/<service>`, are still the standard app's, for everybody. "Standard app" in the bar changes over
  at `/admin` itself, as on every page that both apps have.

### Fixed

- **No button of the looks fades to its color while the home page loads.** A slow phone could paint it before the
  HTML knew which look is on.

## Five looks for the whole app (2026-12-29)

No migration. All of it is only for an app that has the quickdraw-ui one. Such an app takes over
`apps/web-experimental`, the pattern for `chunks` in `apps/web/next.config.mjs`, `apps/browser-tests` and
`scripts/strip-experimental.mjs`. If it has changed colors in a page's `*-look.ts`, they go into a look: those
files only say how large a box is and what it's there for.

### Added

- **Every page of the quickdraw-ui app has five looks:** Bones, Office, Quickdraw, Day and Book. One chooses
  at the lower edge of the home page. Elsewhere there's a button with the look's name in the bar, and on a
  phone the names stand in the sidebar. The list of boards and the lab have them too. A board keeps its ink.
- **A new look is one file** in `apps/web-experimental/src/looks`. It says what each job looks like, such as "what
  one mostly presses", and then every page has it.
- **The browser tests measure how well one can read each word,** in a picture of every page in every look, also
  below the hand. And they compare the first picture of a page with the one after its script in all five.

### Changed

- **Whoever has chosen no look sees Day by day and Quickdraw at night,** as their device has it. That was Bones,
  which is one press away. If you want another one, it's one line (`USUAL` in `src/looks/names.ts`).
- **"Dark Mode" leads from Day to Quickdraw and back.** Office and Book are always bright, and Bones has both
  sides, as before.

### Fixed

- **One can read a button in the bones while a finger holds it down.** Light words stood on light gray there.
- **"Play the demo" keeps its color below the mouse.** In the glass, the quiet look of a link showed through.

## The quickdraw-ui app is quicker on every visit, and says when the server is slow (2026-12-29)

No migration. Most of it is only for an app that has the quickdraw-ui one. Such an app takes over
`apps/web/next.config.mjs`, the new route `apps/web/src/app/%5Fui`, `apps/web-experimental` and
`scripts/strip-experimental.mjs`. Every app can take over `apps/browser-tests/global-setup.ts` and
`packages/shared/vitest.config.ts`, for the last point below.

### Changed

- **A browser keeps our files for a year and doesn't ask for them again:** the scripts in `/_ui/chunks`,
  and each file with this build behind `?v=`. Before, every visit asked for all thirty of them. The server
  gives that year only to files of its own build, because during a deploy a new page can ask an old server.
  If you have a CDN in front, it has to go by what the web server says, and what stands behind the `?` has to
  count as a part of the address. Otherwise it sends old files after a deploy.
- **The build has a number of its own** (`generateBuildId` in `next.config.mjs`), and it stands in the
  addresses of our files.
- **A private page asks for all of its code at once,** also for "Sign In Required", which it waited for
  after everything else. That's one or two answers less to wait for on a first visit.
- **An address that no page has answers 404,** with our "Not Found" as before. It was 200.

### Fixed

- **Enter in a chat is never forgotten.** Until the messages were there it did nothing, and before the
  page's script it began a new line. Now the page sends what stands in the field as soon as it can, once.
  So it does when the last message is still on its way, and when somebody has gone on to another page.
- **A chat and the profile say "Warming up the server…"** when it takes long, as the list of chats does. On
  a phone, both had gray places for ever.
- **On paper, a page has the whole width.** The menu and the members of a chat stood beside it, and a
  chat was one word wide.
- **Two tests no longer fail on a busy computer or in a fresh checkout.** Where `TEST_DATABASE_URL` is set, each
  worker of the browser tests wrote the same database file, and another one could read half of it. And the
  tests of the shared package have a minute, as all others.

## A new app works at once, and CI tries it (2026-12-29)

No migration. Most of it is about new apps. One that was made before and has the quickdraw-ui app takes over
`apps/web-experimental/scripts/build.ts` and `src/pages/home-*.ts`, for the last two points below. Every app can
take over the time limits in its `vitest*.config.ts`. If its `.github/workflows/conveyor-prebake.yml` and
`.devcontainer/conveyor/docker-compose.yml` name another repository than its own, it can delete both.

### Added

- **`scripts/try-fork.sh <folder>` makes a new app and tries it,** with the options of `init-fork.sh`: the
  install, all checks, the build, the unit tests, the web server and the first commit. It says how long
  each of them took.
- **CI does that for four kinds of app** (`.github/workflows/new-app.yml`): with everything, without the
  game, with the standard app and nothing but the basics, and with a name, a port and packages of its
  own. It does so on a pull request that changes what makes a new app, and once a day on `dev`.
- **`scripts/left-behind.mjs` finds what a new app still has of the template:** one of its names, a
  sentence about a file or a script that isn't there, a marker, a link that leads nowhere, an empty folder.
- **What is only about this template has markers of its own, `quickdraw-template`.** `init-fork.sh` takes
  it out of every new app.

### Changed

- **A new app has its own address on GitHub,** in its README and on its home page, once `origin` names it.
  So one sets that first. Before, both led to a repository that doesn't exist, in the account of the
  template's owner.
- **A new app begins a changelog of its own,** and says in there and in its README how it was made. The
  template's history stays in the template.
- **Its home page no longer says how to make an app of it,** and no text in it speaks of `init-fork.sh`,
  which is gone by then.
- **The two files that Conveyor wrote for the template's repository stay out of a new app.** Conveyor
  writes them for the one that is connected to it.
- **The README's Quick Start says what one had to guess:** which tools it takes, where to press, and where
  the chat is. Somebody who knew nothing of the app had followed the old one.
- **`docker compose` in the place of `docker-compose`,** which new installations of Docker don't have. And
  it waits until the database answers.
- **Prisma no longer tells you to run `npm` for its next version** (`PRISMA_HIDE_UPDATE_MESSAGE` in
  `.env.infra`). Upgrades come as pull requests.

### Fixed

- **The unit tests pass in a new app before its first commit.** One of them looked for `init-fork.sh`.
- **With a port of its own,** a pod's start script and a preview during development no longer name 4000.
- **A sound app no longer counts as broken on a small or busy computer.** `init-fork.sh` runs the tests of one
  package after the other, and a test has a minute, no longer five seconds.
- **CI also tests the shared package in an app without the game.**
- **Right after `bun run dev` says "Ready", the page is there.** For a few seconds it was "Not Found", on
  every start. Now it says "One moment…", and becomes the page by itself.
- **On the home page, the last cards are as wide as all others,** also in a row that isn't full, as a new
  app has one. They were narrower there, beside a wide gray box.

## What people write on a board is only something to read, and a full board can get smaller again (2026-12-29)

No migration. A fork with boards takes over `apps/api/src/services/board`, `apps/api/src/board-tools.ts`,
`packages/shared/src` (`names.ts`, `index.ts` and `contracts/user.ts`). One without them takes only the last three.
`DEPLOYMENT.md` says what to know before boards are there for everybody.

### Changed

- **A name takes one line.** In `updateUser`, a space takes the place of a line break or a tab, and other signs that
  nobody sees leave nothing behind. A name in any language stays as it is, with its accents and emoji. A board
  does the same with names that came from Google, Discord or GitHub, and cuts them after 60 letters.
- **An agent hears what a board is for, and whose words it reads.** Each tool and each answer says that a
  board is about the drawing. Names have a mark that only the server writes: `@"Ada" tells you in "Menu"`.
  An agent also hears who its own person is, and who may only look. It draws for whoever may draw, and
  answers the others in words. Signs that nobody sees are written out for it, such as `\u200b`. Whoever reads
  these answers with a program of their own has to know the new form.
- **A full board can get smaller again.** Only the drawing and what stands beside it count, and a stroke that
  makes that smaller is taken. A remark at a box that is gone still counts. When very much was just renamed or
  moved, renaming and moving wait for a while.
- **A stroke that a page sends again after a restart is drawn once,** also when others have drawn up to 400
  strokes meanwhile.

## The browser tests are only red for a reason, and leave no server behind (2026-12-29)

No migration. A fork takes over `apps/browser-tests`, the script `test:browser` in the root's
`package.json`, the entries in `knip.json`, and the jobs `browser-shards` and `browser-tests` in `ci.yml`.
With the game, also `useHasScript.ts` and `PreGameDialog.tsx` in `apps/web/src/components/game`.

### Changed

- **A check waits up to 20 seconds and a test has 90,** instead of 5 and 30. Both are only there to end what
  hangs, and a green run is as quick as before.
- **CI runs them on two machines,** the desk on one and the phone on the other. The check is still called
  `browser-tests`, and stands for both. A failed half keeps what it saw as `browser-tests-1` or `-2`.

### Fixed

- **A run that is killed ends all that it has started,** within a few seconds: the build, the workers with
  their browsers, and the web server. Before, the server went on until somebody noticed.
- **On a slow computer, a test no longer holds back or refuses files that the page before it still needs,**
  and starting a worker's server and database has a time of its own.
- **At the game, "Log in" and the name can only be used once the page's script is there.** Before, on a slow
  phone, a press or a name went nowhere, and nothing said so.
- **What a test tries again has more patience each time,** and a player in the game's tests who has died
  comes back, also on a slow page.
- **The pictures before and after a page's script are the same with any font.** Where a button began between
  two pixels, its edge could be on either of them.

## The quickdraw-ui app is what one gets, and the standard app is one press away (2026-12-29)

No migration. It's for an app that has both web apps. One that only has the standard one takes
`apps/web/src/lib/site.ts` with its `layout.tsx` and `opengraph-image.tsx`, and nothing else changes there.

### Changed

- **`/`, `/chats`, `/account` and all the others are the app that quickdraw-ui draws.** "Standard app" in
  its bar changes to the one with Next.js and Material UI, at the same address, and "quickdraw-ui app"
  changes back. The browser remembers it with a cookie. So a link that somebody sends works in both.
- **A page that only one app has is there for everybody:** the game, the admin's pages and `/discord` in
  the standard app, the boards at `/board` and the library at `/lab` in ours.
- **A new app has both web apps.** `init-fork.sh --standard-only` takes ours out, which happened without
  any option before. `--with-experimental` still works, and says that it's no longer needed.
- **One file says which addresses are ours** (`apps/web-experimental/src/ours.ts`). The web server's
  settings, the code, the check of the web image and the browser tests read it. So a new page is one line
  there, and then the compiler asks for the rest.
- **Our files are in `public/_ui`.** The first build takes `public/experimental` away.
- **On a phone, "GitHub" is in the menu.** The bar has the switch in its place, as a ⇄ in both apps:
  beside a title, a small one has no room for the words.
- **The site's name, its title and its tagline are in `lib/site.ts`,** and both apps read them there.

### Added

- **A cache never gives anybody the other app,** also not the browser's own after Back. Two answers at one
  address need that: Next.js would let everything on the way keep its pages for a year, for everybody. If
  you have a CDN that keeps pages, it has to go by what the web server says.
- **The home page says to a search and below a link what the standard one says,** and one can put our app on
  a home screen.

### Moved

- **`/experimental` and all below it leads to the same page without it,** with its question. So links to
  boards that were sent around still open them.

## A push has a time limit, and goes to the browsers' push services (2026-12-29)

No migration. It matters only where the VAPID keys are set. A fork takes over
`apps/api/src/services/push-subscription` and `packages/shared/src/contracts` (`helpers.ts`, `index.ts`
and `push.ts`).

### Changed

- **A push ends after 10 seconds in total,** and counts as failed then. The user's other devices get
  theirs regardless.
- **`subscribePush` takes only an https address of a browser's push service:** those of Chrome, Firefox,
  Safari and Edge. The hosts are in `PUSH_SERVICE_HOSTS` in `packages/shared/src/contracts/helpers.ts`, and
  a fork adds one there. Another address is refused with `VALIDATION`, and `POST /api/push/resubscribe`
  answers 400. The log names the host.
- **A stored subscription with another host is removed at the next push** to its user, and nothing is
  sent to it.

## In the experimental app's glass look, what one can press is a real thing (2026-12-27)

No migration. It's only for an app that kept the experimental one.

### Added

- **Buttons, chats in the list and the cards on the home page have a side** in the look "Quickdraw". They
  come toward the mouse, lean a little, and go in when somebody presses them. The first picture has their
  sides already. On a phone they only go in below the finger, and for whoever wants less motion as well.
  What stands in the bar, in the menu and in a chat stays flat.

### Changed

- **There's more room between two chats in the list,** and between the cards of the home page, in both
  looks. So nothing moves from one to the other.
- **The dialog with the code of a card is as high as that code,** and ends at the window. A short one had
  empty room below.
- **The line below "Dark Mode" says whether it's as on the device,** or kept in this browser.
- **Each page has one main title for whoever listens to it,** also in a chat, whose name comes later than
  the page.
- **quickdraw-ui is at its release 2026.12.2.** Since that one, a part that a page borrows lies where the
  first one does, so no drawing says that a second time.

## A page loads no schemas any more (2026-12-27)

No migration. A fork takes `packages/shared` over with its `package.json` and its `tsup.config.ts`,
`turbo.json`, `apps/web/src/components/admin/UserServiceAccessEditor.tsx`, and with the game also
`useParty.ts` and `partyHost.ts` in `apps/web/src/components/game`. Three tests come along:
`packages/shared/src/zod-browser.test.ts`, `apps/web/src/__tests__/browser-contracts.test.ts` and
`apps/browser-tests/tests/no-schemas.spec.ts`.

### Changed

- **`@project/shared` has a build of its own for browsers.** The contracts are all there, and a small
  stand-in takes zod's place in them, so a page loads no schema. For the pages of the experimental app
  that's a fifth to a quarter of all they load. The server, the MCP server, the tests and the API's
  docs read the schemas as before, and a new contract needs nothing for all of this.
- **A page checks a value with a plain guard.** `.parse`, `.safeParse` and whatever else asks a schema
  throw there, so nobody goes on with an answer that isn't one. The editor of somebody's rights checks
  the levels with `isAccessLevel`.
- **Whoever hosts a party still checks all that the others send,** because their page is the server of
  that game. It loads the game's schemas from `@project/shared/checked` when it begins to host, and no
  other page does.

## My account and my profile on pages of the experimental app's own (2026-12-27)

No migration. Only `apps/web/src/lib/push.ts` and the two hooks that use it are for every app.

### Added

- **`/experimental/profile` runs on quickdraw-ui,** in both looks: my face, my name and my address,
  live. The pencil opens a field with the whole name marked. A name that somebody else has says so right
  there, and a new one is everywhere at once.
- **`/experimental/account` does, too:** who I am, notifications with a test, and signing out on all
  devices. It says why notifications can't be on, and what doesn't work.
- **"Dark Mode" is a switch there.** Until somebody presses it, the pages are as the device says. After
  that, all pages in this browser are by day or at night, from their first picture on. Whoever switches
  back to what the device says goes with it again. "Quickdraw" has only a night, and says so.

### Changed

- **The browser's half of push is in `apps/web/src/lib/push.ts`,** without React.
  `usePushNotifications` does what it did.

## The experimental app has a library of its own (2026-12-27)

No migration. It's only for an app that kept the experimental one.

### Added

- **`/experimental/lab` shows every part and every page of the app, each in all its looks:** signed
  out, loading, empty, failed, with a menu open. All of it stands there in both looks, on a desk or a
  phone, by day or at night, with short words or long ones. A press on one opens it alone, and there
  one can type and scroll. Whatever one sees has an address of its own.
- **Nobody writes a story for that.** It comes out of the drawings, so a new state in a drawing is a
  new look in the library, and a new page is there by itself. Any other drawing that is missing there
  fails a test.

### Changed

- **What went wrong with the high scores stands in the middle,** as on all other pages.
- **quickdraw-ui's own pages aren't in the app any more,** such as the garden and a board without a
  server. An old address below `/experimental/lab` leads to the library.
- **On a phone, the parts of the bar are closer together,** so "High Scores" has room beside them, too,
  in a window 360 pixels wide.

### Fixed

- **"High Scores" keeps its title in one line** when the server is slow to wake up, also on a phone. The
  hint stands below the gray rows now.
- **The light around a face or a chosen link isn't cut off** in the glass look: in a chat, in the list
  of its members, and in the menu.

## Who's in a chat, on the experimental app's own page (2026-12-27)

No migration. It's only for an app that kept the experimental one.

### Added

- **What stands beside a chat,** in both looks: its name, its members with what they may do, inviting
  somebody by their name, taking somebody out, and deleting the chat. Nobody sees a button for
  something that they may not do, and that changes the moment their rights do.
- **In a narrow window and on a phone, it slides over the chat.** From 1,180 pixels on, it stands
  beside it.
- **Whoever comes back to a chat has its messages at once,** with the news in them and at the same line,
  also far up. The last five chats go on listening for that.
- **The field of a chat has up to five lines.** Enter sends, and Shift+Enter begins a new line. Without
  a connection nobody can type there, and what somebody has written stays.
- **Whoever gives a chat another name can type at once.** Enter keeps it, and so does going elsewhere.
  Escape doesn't.

### Changed

- **The bar goes over the whole width of a chat's page,** so there's room for the chat's name. In a
  narrow window, the switch between the looks stands in the sidebar instead. Until the name has come,
  its place is gray, and nothing in the bar moves after that.

## The pages of the experimental app are there before their script (2026-12-27)

No migration. It's only for an app that kept the experimental one.

### Added

- **Whoever opens a page of ours reads it at once.** The build writes each one into its HTML, as its own
  screen shows it first, and the script takes over what stands there. On a slow phone, the title is
  there after 0.27 seconds, and before it was 2.3. That holds for every width of the window, by day
  and at night, in both looks and in every ink. Its links work from the beginning, and what somebody
  types or presses before the script has come isn't lost.

### Changed

- **Where one's name will stand there's a gray place at first,** and no "Connecting...". On a desk the
  menu also keeps the places of one's chats, because the device remembers how many there were. So
  nothing moves when they come.
- **A page has the title of its own in the browser's tab from the beginning,** and a page that is read
  without any script has its words.

### Fixed

- **A loud button has its color up to its edge.** One pixel around it had none.

## One chat on a page of the experimental app's own (2026-12-27)

No migration. It's only for an app that kept the experimental one.

### Added

- **`/experimental/chats/[chatId]` runs on quickdraw-ui,** in both looks: one reads and writes there,
  live. It opens at the newest message, and what one reads stays where it is, whoever writes or
  deletes. What one sends is there at once, and what the server refuses stays with "Retry" and
  "Dismiss", also for whoever has left the chat meanwhile and comes back. Several messages in a row by
  the same person show the face and the name once. Who's in the chat, and what one may do there, is
  still in the standard app.

### Changed

- **One sees faces and the logo,** in a chat and in the frame, with a new quickdraw-ui. Until a face
  has come, that's the first letter of the name. The logo is the standard app's `logo.png`.
- **The keys turn the pages of a list** on every page of ours: Space, Page Up, Page Down, Home and End.

### Fixed

- **A page of ours begins as soon as it's known whose session it is.** It waited for that person's own
  row before, and said "Connecting..." for good when that didn't load.

## One's chats on a page of the experimental app's own (2026-12-27)

No migration. It's only for an app that kept the experimental one.

### Added

- **`/experimental/chats` runs on quickdraw-ui,** in both looks: all of one's chats, live, the one
  with the newest message first, and a dialog for a new one. The server is asked once for this list
  and for the one in the sidebar.
- **A page that's only for whoever is signed in** says so to everybody else, and leads to the sign-in
  and back. When a session ends elsewhere, that takes the place of the page at once.

### Changed

- **Both menus of its frame open at their buttons,** with a new quickdraw-ui. And what is a page's
  own is its `<main>`, so the standard app's tests of the list run against this one, too.

## The home page of the experimental app (2026-12-27)

No migration. It's only for an app that kept the experimental one.

### Added

- **`/experimental` is the starter's home page, drawn by quickdraw-ui,** in both looks: what it is,
  what one gets, with the real code behind each card, and how one begins. Its words, its code and
  its commands come from the standard app's files, so a fork changes them once.
- **The menu leads to the boards and to the lab,** which only this app has.

### Changed

- **The old page with its canvas is gone,** and so are `index.html`, `main.ts`, `home.ts` and
  `live.ts`. All pages of the app have one HTML now (`pages.html`).
- **The standard landing page keeps its plain parts in files without React** (`content.ts`,
  `tokens.ts` in `components/landing`), because both apps read them.

## One signs in on a page of the experimental app's own (2026-12-27)

No migration. It's only for an app that kept the experimental one.

### Added

- **`/experimental/auth/login` runs on quickdraw-ui,** in both looks: every way in that the server
  has, the demo people where they are on, and what went wrong. Whoever signs in is back where they
  were, and whoever is signed in already goes there at once.
- **Whoever calls it off at a provider stays in the app that they came from.** The API sends every
  failed sign-in to `/auth/login`, and that page leads on to the other app's when it began there.

## One tries a page that one has drawn (2026-12-27)

No migration. It's only for an app that kept the experimental one.

### Added

- **"Try" at a board, and a press on a page:** it fills the window and works like an app. A press
  follows its arrow, to another page or to a dialog, and nothing of that changes the drawing. What
  others draw meanwhile is there at once. Escape, the small button at the edge and the back button
  of a phone lead back to the board. Whoever may only look can try a page, too.
- **A board reads what chats and agents write anyway,** such as `→`, curly quotes, `height 64`,
  `delete` and `swap A and B`.

### Fixed

- **A look that somebody chooses while the next page is still on its way** is on that page, too.
- **A page that is too old for the server** says so and offers to load again, when loading again
  once by itself didn't help. It said that it was connecting, for good.

## The same pages in two looks (2026-12-27)

No migration. It's only for an app that kept the experimental one.

### Added

- **A switch in the bar changes the look of all pages,** on a phone in the menu: "Bones", in the ink
  that somebody has chosen, and "Quickdraw", dark glass with light at its edges. The page goes on
  meanwhile, nothing in it moves, and the choice stays on the device.
- **The first three places of High Scores are worth being looked at,** and one's own run says "You".
- **A box at a board grows with its words while one types,** and its neighbors make room.

## The first pages in the frame of the experimental app (2026-12-27)

No migration. It's only for an app that kept the experimental one.

### Added

- **High Scores runs on quickdraw-ui,** at `/experimental/scores`: with live data, on a desk and a
  phone, by day and at night. Around it is the frame that all other pages get: the sidebar with the
  latest chats and whoever is signed in, and the bar with the way to the other pages.
- **One goes from page to page without loading anything.** Back and forward lead to the row where one
  was, with what had the focus, also after loading the page again. After a deploy, the next page is
  loaded for real.
- **An address that nobody has says "Not Found",** and one that only the standard app has so far
  leads there. The build reads those addresses from the standard app's folders.

### Changed

- **`index.html` is the home page only.** All other addresses below `/experimental` that aren't a
  board or the lab get `pages.html` (`apps/web/next.config.mjs`).

### Fixed

- **A thread's pin at a box stayed gone** when one stroke had moved that box into another one and
  deleted it, and somebody took that back.

## A die turns the board (2026-12-27)

No migration. It's only for an app that kept the experimental one.

### Added

- **A small die in the lower right corner turns a board.** It has four faces: the front, from the
  left, from the right, and as if the board lay on a table. The keys `1` to `4` are the faces, too.
  From the side, the layers of a page come apart, so one sees what lies in what, and one can select
  a box there or say something about it. Whoever draws or types gets to the front for that.

## States, lists and one editor at a board (2026-12-27)

No migration. It's only for an app that kept the experimental one.

### Added

- **A box can look another way,** such as a list that is empty or still loads. Its states are small
  words at its corner, and a press on one shows that state to whoever has pressed. Until then, one
  sees the rows of a list, and no errors.
- **Whatever one pulls at a board snaps into place,** beside its neighbors or as large as they are.
  Thin lines say why, and the others see them, too. `Alt` lets go of all of it.
- **One editor for whatever is selected.** On a desk it stands at the left by itself. In a narrower
  window, `E` or "Everything about it" opens it.
- **One chooses the ink in the menu of a board.** It stays on the device, and the list of boards has
  it, too.
- **One page in three looks,** in the lab at `/experimental/lab/garden`. The start page leads there.
- **An agent knows about states.** It hears what doesn't fit in each of them, and when the rows are
  still there in a list that it has drawn empty.

### Changed

- **An agent hears one sentence about a page that somebody has deleted,** also when others still
  needed a part of it.
- **Where many people don't fit into the corner, there's a number.** A press on it lists them.
- **quickdraw-ui follows the pins of the threads** (`Room.follow`), so `pins.ts` is half as long.

### Fixed

- **An agent that wrote the whole first word of a thread began another one,** when the title was
  only the beginning of that. So did one that wrote the address of the thread's box as its title.

## A page that is opened during a deploy (2026-12-27)

No migration. It's only for an app that kept the experimental one.

### Fixed

- **A page that got no scripts stayed empty** until somebody loaded it again. Now it says
  "Connecting…" until the web server answers, and then loads again by itself.
- **A connection that hung cost 20 seconds.** It's given up after eight.
- **While a server was built where it runs, a new page was broken until the restart,** and in that
  browser for two more minutes. The new files lay there already, but the old server didn't know the
  names of the new scripts, and answered with the start page. Now the experimental pages are bundled
  after `next build` (`apps/web/package.json`), a file that isn't there is a 404 (`next.config.mjs`),
  and a page asks for its files past the browser's cache before it loads again.

## The board's second version (2026-12-26)

No migration. It's only for an app that kept the experimental one.

### Added

- **A tool for each thing that one does at a board.** They stand at the top, and on a phone
  near the thumb. A letter chooses one, and `?` shows all keys. With "Select" nobody draws by
  accident any more.
- **What is about the whole board stands at the lower left:** how near one is, taking back, all
  pages, and behind the three dots "Copy for an agent" and "Paste". What is about the selected
  box stands in a small bar at that box.

### Changed

- **The title, "Share" and "Agents" stand in the upper corners,** beside whoever is there and
  the threads. Nothing lies over anything else, also on a phone.
- **Everything is in one ink,** off-black on off-white by day and the other way round at night.
  A color always means that somebody is there. The list of boards, "Share" and "Agents" have
  the same ink.

### Fixed

- **Somebody who had just come was invisible now and then,** until they moved. Their first
  hand got lost when something else went out in the same moment.
- **A page that has missed a stroke** gets the whole board once more, and goes on. It used to
  stay behind until its connection broke.
- **Whoever opens a thread sees all of its pins.** The panel used to lie over some of them.

## Talk at a board (2026-12-26)

One migration adds the tables `board_threads`, `board_words` and `board_pins`. It's only for
an app that kept the experimental one.

### Added

- **People and agents talk in threads beside the drawing.** An agent hears a word at once,
  with the boxes that it's about, also in the middle of its wait. It used to hear a remark
  only after everybody had rested.
- **A thread points at its boxes with numbers:** 1, 2, 3. A number stays at its box when that
  gets another name or another page. When somebody deletes the box and takes that back, the
  number is there again.
- **Only one agent takes a matter:** the one that has drawn there last, or else the one that
  has waited longest. The others can read who is on it. When that one has gone, the next word
  goes to another one, and a word that nobody has heard waits for whoever comes.
- **`board_say`** in the MCP server: an agent says something in a thread, and points with
  addresses in brackets, such as `[Home.Menu] is too small`.

### Changed

- **`board_ask` asks in a thread,** and the next word of a person there is the answer. Before,
  `board_point` asked with a remark in the drawing.
- **A deploy ends no agent's wait.** It asks again until the server is back, and so does a
  look at a board. A word that somebody writes meanwhile goes out by itself.
- **An agent hears that it should wait again** after everything that it does, as long as a
  person is there. A small model used to leave after its first answer.

### Fixed

- **The Storybook build stopped now and then** ("EEXIST: file already exists"), because the
  public files were copied twice at once.

## Find a page at a board, and copy to any agent (2026-12-26)

No migration. It's only for an app that kept the experimental one.

### Added

- **"Copy for an agent" takes a board into any chat,** and Ctrl+V draws what comes back, as
  one step. Everybody at the board sees it at once. Ctrl+C and Ctrl+X take a page or a box
  along, also to another board. On a phone, both are behind "More".
- **"Pages" finds a page by its name** on a board with more than three. From afar, one can
  read the headings of the rows, and two presses on a page go there.
- **One watches an agent draw,** box by box. Nobody has to wait for that: any press shows all
  of it.
- **A button can be on, such as a tab, or disabled.** "What it is" has both, and an agent
  reads and writes them.
- **A board prints on one sheet,** in light colors, also at night. A window that moves to
  another screen stays sharp.

### Changed

- **Arrows go around the pages in between,** and their words lie on nothing.
- **In a row, a button is only as high as it needs,** and stands in the middle.

### Fixed

- **No typed letter gets lost** in a field of a page where something else comes in at the same
  moment.

## Arrows, questions, and who is there (2026-12-26)

No migration. It's only for an app that kept the experimental one.

### Added

- **An agent's question stands at its box, in a bubble,** and one answers right there. The
  agent hears the answer in its next turn. With "Say something", people leave a remark at a
  box as well.
- **One sees who is at the board,** as round signs at the upper right. A press on one
  follows them, also an agent that draws where one doesn't look.
- **Arrows between boxes are there to see and to draw,** with what they do on them.
- **An agent moves whole rows,** gives a heading other words, and leaves a remark at a box.
  A desk and its phone stand closer together than two pages that have nothing to do with
  each other.

### Changed

- **What was said at a box goes with it** when somebody deletes it, and comes back with it.
  It used to turn up again at the next box that got the same name.

## An agent puts its pages in rows (2026-12-26)

No migration. It's only for an app that kept the experimental one.

### Added

- **An agent says where its pages stand,** in words and never in pixels.
  `line up "2 Chats": Your chats, One chat` puts them side by side with a heading, and
  `write "Ask first": above Your chats` writes a sentence on the board. That goes into the
  same `board_change` as what it draws, so six new pages can come in two rows at once.
- **It reads how a board lies.** `board_read` names the rows with their headings.
- **"Take that back."** `board_undo` takes back the last thing that the agent has done, all
  of it, and once more the one before. What others have worked on since then stays, and it
  says so.
- **"What it is"** makes a button, a field or a database of a box, with one press.
- **One can delete any page,** also when others show a part of it. The next page that shows
  that part gets it, and the board says so.

### Changed

- **An agent may draw a page that it knows already in one call.** It was told to draw five
  boxes at a time, and still is while somebody draws along.

## Delete a board, or leave one (2026-12-26)

No migration. It's only for an app that kept the experimental one.

### Added

- **The list of boards gets shorter, too.** The dots at a board delete it, or leave it when
  it's somebody else's. A dialog asks first, and says who loses the board as well. The row
  goes at once, wherever else the list is open.
- **Whoever is at a board while somebody deletes it reads that,** and nothing of the
  drawing stays on their page.

## Knock at a board (2026-12-26)

No migration. It's only for an app that kept the experimental one.

### Added

- **Whoever has the address of a board can knock.** Whoever may share the board sees who
  it is, and lets them draw, only look, or neither. Then their page opens by itself.
- **From outside, nobody learns whether there's a board.** The page and the server say the
  same in both cases, and also when somebody has said no. A knock is never stored.

## Share a board by name (2026-12-26)

No migration. It's only for an app that kept the experimental one.

### Added

- **"Share" at the corner of a board says who may come here,** and whether they draw or
  only look. A press changes that, and a cross takes somebody off. One adds somebody by
  their name, with or without its capital letters. Only the owner sees it, and whoever has
  Admin on the board. "Copy the address" is there, too.
- **A page opens by itself** as soon as somebody shares its board, and it closes when they
  take that back.

### Changed

- **Sharing a board only adds people** (`share` and `shareByName`). Whoever is on it at
  another level stays as they are, and `setLevel` changes that. So nobody makes an admin
  less by typing their name.

### Fixed

- **Once a session has ended, nothing of a board stays on the page.** Whoever had signed
  out everywhere still had the whole drawing on an open page, behind the words "You are
  signed out."
- **An agent on this machine takes its own key,** and not the newest one. That could be
  one that its person had made for another machine.

## An agent draws at a test site (2026-12-26)

One migration adds the table `board_keys`. It's only for an app that kept the
experimental one.

### Added

- **Somebody draws on their phone, and the agent on their computer draws along.** A phone
  doesn't reach the computer, but both reach a test site. There, "Agents" at the corner of
  a board makes a key. Its two lines go into `.env.local` where the agent runs, and from
  then on its tools draw at that site.
- **A list of the keys,** with when each was used last. "Take back" ends one at once.
- **`BOARD_KEYS=on` switches that on,** for a test site. The API refuses to start with it
  in production, and anywhere else it's off. On a developer's own machine nothing changes.

### Fixed

- **An agent notices when a board has lost something in a crash.** The board counts its
  strokes, and after a crash others got the numbers of the lost ones. An agent that knew
  those took the drawing for another one. Now it's told to read the board again.

## Draw together (2026-12-26)

No migration: the table `boards` came with "A board lives on the server", below. It's
only for an app that kept the experimental one. Run `bun run build` once, so that the
MCP server knows `answer`.

### Added

- **People and agents draw an app together, at `/experimental/board`.** The list has
  one's own boards and those that others share, with who is on them and when they were
  drawn on last. "New" makes one. A press opens it in the whole window, on a desk and on
  a phone. Everybody there sees each stroke at once, and where the others are and what they
  have in hand. Whoever may only look has nothing to draw with.
- **A lost connection costs nothing.** What somebody draws meanwhile stays on their page
  and goes to the server by itself. Whoever closes the page before that is asked first.
- **An answer from the chat gets onto the board.** Somebody may answer an agent's
  question in the chat. Then the agent brings it over with `answer` of `board_point`: the
  question goes, and their words stand there.

### Changed

- **Each page of the experimental app is an HTML file with a script of its own,** and
  what several scripts share is loaded once. A fork with pages of its own there takes
  `scripts/build.ts` and the rewrites in `apps/web/next.config.mjs`.
- **A page there downloads less,** because zod's messages in some fifty languages stay
  out of it: 145 KB for the home page, compressed, where it took 157.

## What goes wrong says so (2026-12-26)

No migration. `chatService.inviteByName` can answer `{ error: "already_member" }`: a
client of your own that calls it shows that too. `usePushNotifications` gives `support`
instead of `supported`, and its `subscribe` and `unsubscribe` reject when they fail.

### Fixed

- **An invitation by name never changes a member.** Whoever typed the name of a moderator
  or an admin into "Invite User" made them a reader. Now their level stays, and the field
  says that they are in the chat already. `inviteUser` still changes levels, on purpose.
- **What can't be loaded says so, and can be tried again:** the recent chats in the
  sidebar, my profile, my account, and a user's rights in the admin screens. They looked
  empty, or loaded forever.
- **Notifications:** the line below the switch says when the browser can't show them, or
  the server isn't set up for them. When switching them on or off fails, or the test
  does, a toast says why. The switch shows "on" only once the server knows the device.
- **The Discord activity** that can't sign in says so in plain words and has "Try again".
  The technical reason is in the console.

## The lab has a board to draw on (2026-12-26)

No migration. It's only for an app that kept the experimental one.

### Added

- **`/experimental/lab/board`:** one draws an app there, with the mouse or a finger. A box
  on the empty board begins a page, and one on a page lands in it. It's quickdraw-ui's own
  page, without a server: what somebody draws stays in their browser.

## An agent takes its turn (2026-12-26)

No migration. It's only for an app that kept the experimental one. Run
`bun run build` once, so that the MCP server has its new tools.

### Added

- **`board_wait`: a conversation instead of orders.** It answers as soon as somebody
  has drawn on the board and rests for 2.5 seconds, and says who did what. So the agent
  goes on by itself. After 50 seconds without news it says so, and after three times
  that the agent can stop.
- **`board_point`** shows everybody a box, or asks a short question there. The question
  stays until somebody answers it, and each agent has one open at a time.
- **An agent hears what it can't see:** what sticks out of its box, and which words don't
  fit, on the pages that it has changed.

### Changed

- **Signing out everywhere ends an agent's call at once,** also in the middle of a wait.
  A server root of your own calls `boards.sendAway(userId)` for that, as
  `apps/api/src/index.ts` does.

## An agent draws on boards (2026-12-26)

No migration. It's only for an app that kept the experimental one. Run
`bun run build` once, so that the MCP server has its new tools.

### Added

- **`board_new`, `board_read` and `board_change`** in the MCP server: an agent such as
  Claude Code makes a board, reads it and draws on it, with small changes in short text.
  Everybody at the board sees that at once, because the tools call the running API.
- **An agent has the rights of the person it works for** (`MCP_USER_ID`), and never
  more. It can't share a board or delete one.
- **A key that opens boards and nothing else.** The MCP server makes one by itself, and
  it counts only on the developer's own machine. "Sign Out All Devices" takes it back.

## The API starts sooner (2026-12-26)

No migration. A fork takes `apps/api/src/telemetry.ts` and what `index.ts` does with
it. A fork that calls `startTelemetry` itself awaits it now, and gives its `tracing` to
`createServer`.

### Fixed

- **What traces need is loaded only when they are on.** Every start loaded it, also
  without `OTEL_EXPORTER_OTLP_ENDPOINT`. Without it, the API listens after 494 ms on
  one processor core, where it took 585, and after 2.0 s on a quarter of one, where it
  took 2.4.

## A board lives on the server (2026-12-26)

One migration adds the table `boards`. It's only for an app that kept the
experimental one. The page for it comes next.

### Added

- **`boardService` keeps drawings that people and agents change together, live.** A
  board belongs to somebody and is shared like a document: to look, to draw, or to
  share and delete it. Every page at a board sees each stroke and each hand at once.
- **Nothing that was drawn gets lost** when the server restarts, when a page loses its
  connection, or when two servers run side by side during a deploy. Only a crash costs
  something: the last five seconds, and what was drawn until the server is back. The
  page says so.

### Changed

- **A server makes its open boards itself,** with `createBoards(db)`, and closes them
  before it closes itself, as in `apps/api/src/index.ts`. A server root of your own
  does the same.
- **Boards need a single API process,** as the game does. The deploy has one already
  (`--max-instances=1`).
- **The app, the API and the shared package name the same commit of quickdraw-ui.**
  `ui:update` moves it in all three.

## The lab shows every drawing as a page (2026-12-26)

No migration. It's only for an app that kept the experimental one.

### Added

- **`/experimental/lab` shows each drawing of quickdraw-ui as a real page,** light
  and dark, with its states, on a desk and on a phone. The box that the engine
  draws so far moved to `/experimental/lab/box`.
- **Each page of the lab leads back to the app.** There was no way out on a phone.
- **`bun run --cwd apps/web-experimental ui:update`** takes the newest
  quickdraw-ui. It checks the types and opens each page of the lab in a real
  browser.

### Changed

- **quickdraw-ui's type `Box` is called `Shape`.** Code that draws takes the new
  name.

## The page itself scrolls (2026-12-26)

No migration. A fork takes the rules for `html` and `body` in
`apps/web/src/app/globals.css`. If its top bar isn't 64 px high,
`scroll-padding-top` there takes the bar's height.

### Fixed

- **"Back" returns to the old place in a long list.** It led to the top.
- **A new page starts with its title in view.** A list that was loaded already
  started with its title and its buttons under the top bar, for whoever came from
  further down on another page.
- **A dialog doesn't push a long page to the side any more,** on a desk that shows
  scrollbars. It moved by 5 px.

### Changed

- **The window scrolls now, not `body`.** Code that reads or sets
  `document.body.scrollTop` takes `window.scrollY` and `window.scrollTo`.
- **The icons in the top bar stand 10 px further left on a long page,** on a desk
  that shows scrollbars: the window's own takes that room.

## A version that was built before shows its own pages (2026-12-26)

No migration. A fork takes the function at the end of `apps/web/next.config.mjs`,
and `global-setup.ts` and `playwright.config.ts` in `apps/browser-tests/`.

### Fixed

- **An app that goes back to an earlier version shows that version.** It showed the
  newer one, on every page that somebody had opened, when both were built in the
  same folder and turbo brought the earlier build back from its cache. `next start`
  keeps those pages inside its build. A server starts without them now. Vercel, the
  Docker images and builds with `TURBO_FORCE=true` never had this.

### Changed

- **A page that renews itself (`revalidate`) starts over when the server
  restarts,** as it was built. This app has none.
- **The browser tests fail when a server starts with another one's pages,** or when
  a new version of Next keeps them somewhere else.

## A changed name shows in open chats at once (2026-12-26)

No migration. A fork takes the changes in `ChatWindow.tsx` and `ChatSidebar.tsx`
in `apps/web/src/components/chat/`.

### Fixed

- **An open chat shows a new name or picture at once,** beside everything its owner
  wrote and among the members. It kept the old one until it was loaded again, so
  one person could stand there under two names. The page had the new name all
  along, for the pictures in the list of members, and asks for nothing more now
  than the authors who have left the chat.

## "Load older messages" keeps your place (2026-12-26)

No migration. A fork takes `KeepPlace.tsx` and `MessageList.tsx` from
`apps/web/src/components/chat/`.

### Fixed

- **What you read stays where it is on the screen** when older messages load. The
  list jumped to the oldest ones, and the line you were at was gone. `KeepPlace`
  needs no help from the browser for it, which Safari doesn't give. It also holds
  your place when a message further up is deleted.
- **The button keeps its height while it loads.** It got shorter with its spinner,
  and everything below it twitched.

## Every page in a real browser (2026-12-26)

No migration. A fork takes `apps/browser-tests/` with the server it starts
(`apps/api/src/__tests__/utils/browser-server.ts`), the demo's rows
(`packages/db/src/demo.ts`), the lint rule `project/by-role-and-name` and the CI
job `browser-tests`, then changes the tests with its pages.

### Added

- **`bun run test:browser`:** 41 tests use every page the way people do, on a
  desk and on a phone, in Chromium. They sign in, write to each other, get
  refused, lose the connection and look after the admin tables. Each worker has
  the real server and a database in memory, so nothing else is needed.
- **The same tests judge the experimental app.** A page it doesn't have counts as
  "not built". Once it's in the list (`apps/browser-tests/apps.ts`), its tests
  have to pass.

### Changed

- **`check:web` is gone.** Its session of the game is one of the browser tests
  (`bun run test:browser -- -g "whole session"`), and the CI job `check-web` is
  now `browser-tests`, in every app and not only in those with the game.
- **`bun run --cwd apps/api playwright:install` moved** to `apps/browser-tests`,
  and for `bench:web` to `apps/bench-web`.

### Fixed

- **A chat stays where somebody reads older messages, also when the newest one is
  deleted.** It jumped to its end when the message before that one was their own.
- **An address that no page has** no longer shows "\_not-found" in the top bar for
  a moment. The bar is empty there.

## A second web app, drawn by quickdraw-ui (2026-12-26)

No migration. An app that was made from the template before needs none of this.

### Added

- **`apps/web-experimental`,** a second web app on the same server, session and
  live data, without React. quickdraw-ui draws it on a canvas. So far it has one
  page, which says who you are and how many chats you have. The flask in the
  standard app's top bar opens the page you're on over there, and a link leads
  back.
- **`/experimental/lab`** shows quickdraw-ui's own demo pages.
- **`init-fork.sh --with-experimental`** keeps the second app in a new one.
  Without the option it goes, since it's an experiment.
- **`QUICKDRAW_UI`** in `.env.local` makes `bun run dev` draw with a folder of
  quickdraw-ui in place of the pinned commit.

### Changed

- **The web app's build makes the experimental app first,** as plain files in
  `apps/web/public/experimental/`. `apps/web/vercel.json` runs `bun run build`
  for that, and no longer `next build` alone.
- **`init-fork.sh` checks the new app before it ends, also without options.** It
  did so only with a `--without-` option, and takes about a minute longer now.
  With `--with-experimental` alone nothing is taken out, so nothing is checked.

### Fixed

- **In development, a sign-in comes back to the page that asked for it.** It
  always ended on the home page there, because React runs an effect twice in
  development (`apps/web/src/app/auth/callback/page.tsx`).

## The small faults that people ran into (2026-12-26)

No migration. Two files stop changing by themselves in every checkout. A fork
takes `experimental.agentUpgrade: false` in `apps/web/next.config.mjs`, and
commits the `apps/web/.storybook/storybook.lock` that its own Storybook wrote.

### Fixed

- **On a phone** the menu closes after a choice, a tap on an admin row opens
  its details, the pencil that renames a chat shows, and the name field on the
  profile has room to type. With the phone held sideways, the game's dialog
  scrolls and its chat can be closed.
- **A guest's name that the server refuses** (an emoji, an exclamation mark) is
  refused with a reason. The button did nothing.
- **A chat stays where somebody reads older messages** when another one
  arrives. A message from another day shows its day.
- **Enter leaves a word alone that an input method still composes** (Japanese,
  Chinese, Korean), in every text field: `isComposing` in `lib/keys.ts`. It sent
  the half-written word.
- **A chat that didn't load says so,** and an open one stays when the server
  fails after a reconnect. Both read "Chat not found". A chat that isn't there
  has no sidebar beside it.
- **A chat that can't be created says why,** and a second Enter makes no second
  one.
- **A crash stays on its own page:** whoever goes to another one leaves it
  behind (`ErrorBoundary`).
- **Admin:** "Rows per page" works, deleting the last row of the last page leads
  to the page before, and "Reconnecting…" shows there too.
- **Inside Discord** the game's dialog doesn't link to "All high scores", which
  left the activity.
- **Every control has a name,** for screen readers and for browser tests
  (`apps/web/src/__tests__/names.test.tsx`). Admin rows open with the keyboard.
  In the sidebar, "Chats" is a link beside its arrow and not inside it.
- **The right sidebar's story** in Storybook draws the sidebar. It showed an
  error page.

### Removed

- **`chatService.adminCreate`,** and with it "Add New" on the chats' admin page
  and the MCP tool of that name. A chat made there had no member, so it was in
  nobody's list. `createChat` makes its caller the chat's Admin.

## Four small faults that every app copied (2026-12-26)

No migration.

### Fixed

- **The game's chat opens over the start dialog,** and over the one after a
  death. It lay under them, where nobody could use it or close it.
- **"Chats" and "High Scores" say so when their list didn't load, and offer
  "Try again".** They showed "You don't have any chats yet." and a table
  without rows. The new `LoadFailed` in `components/feedback/` does it for any
  list, and `FeedbackPanel` takes a button (`onAction`) as well as a link.
- **A chat message keeps its line breaks,** and a long address wraps inside its
  bubble.
- **A short phone shows the whole logo on the landing page.** The top section
  grows with its content, with 32 px free above and below.

## A new app has a green CI, also without the game (2026-12-26)

No migration. An app made with `--without-game` before this changes one line by
hand, or both of its `test` jobs stay red: in `.github/workflows/ci.yml`, the
step "Build shared packages" runs

```yaml
run: bunx turbo build --filter='./packages/*'
```

An app whose `dev` still has the template's names merges its `main` into it.

### Fixed

- **CI builds the packages that are there.** The step named `@project/bench`,
  which `--without-game` deletes, and turbo stops at a package it can't find.
- **`strip-game.mjs` stops when a file still names a package it deleted,** and
  names the file.
- **The first-day steps bring the renamed app to `dev` too, also if `dev`
  exists.** They said to skip that, which left the template's names there. The
  steps `init-fork.sh` prints now name `git remote set-url` before the push.
- **`docs/upgrades.md` and `.github/dependabot.yml` say what really comes:**
  quickdraw's major versions come as a pull request too, and the monthly pull
  request can need a change to the code.

## Upgrades come by themselves (2026-12-26)

No migration. Run `bun install`. A fork needs the branch `dev` and one GitHub
setting: `docs/upgrades.md`, which also says whose code runs there. Both files
below work only from the default branch, so an app that has them on `dev`
starts with its next release. A new fork starts with its first push.

### Added

- **`.github/workflows/quickdraw-upgrade.yml` brings each quickdraw release as
  a pull request into `dev`,** with the codemod's edits. A patch merges by
  itself once its CI is green.
- **`.github/dependabot.yml` brings small updates of the other packages once a
  month,** in one pull request. Major versions, the linter, the formatter, knip
  and `@rallycry/conveyor-skills` don't come by themselves.

### Changed

- **quickdraw 5.3.0**, with its new skill `quickdraw-upgrade`.
- **CI audits a run started with `workflow_dispatch` too,** on any branch but
  `dev` and `main`: it fails on the advisories the branch adds to `dev`.
- **quickdraw's `no-bare-bun.mjs` replaces `disallow-bare-bun.sh`.** A fork
  points its line in `.claude/settings.json` at the new file and deletes the
  old one.

- **The logo's `Image` takes `preload` instead of `priority`,** which Next 16.5
  deprecates and lint then refuses. It does the same.

### Fixed

- **The unit tests pass in a fork with a port of its own.**
  `load-env.test.ts` expected port 4000 after `init-fork.sh <name> <port>`.

### Removed

- **`renovate.json`.** Its app was never installed here. A fork that uses
  Renovate keeps the file, and leaves `.github/dependabot.yml` out.

## `bun run check` passes while the dev server runs (2026-12-25)

No migration. Restart a running `bun run dev`, so that its watchers read the
new configuration.

### Fixed

- **The watchers of `packages/db`, `packages/shared` and `packages/bench` no
  longer empty `dist` before each rebuild** (`clean` in their
  `tsup.config.ts`). A check generates the Prisma client, which makes the
  watcher rebuild, and a lint that read `dist` at that moment reported many
  false `no-unsafe-*` errors. `bun run build` still empties the folder. A
  fork's own package with a `tsup --watch` does the same.

## A phone shows its own layout from the first moment (2026-12-25)

No migration.

### Fixed

- **A phone no longer shows the desktop's side menu until the script has
  loaded.** The server's HTML always holds the desktop's layout, so CSS now
  hides the menu below 900 px (`LeftSidebar.tsx`, `AppBar.tsx` and
  `admin/layout.tsx`). A fork with a shell of its own does the same: put how
  it looks in `sx` breakpoints, and keep `useIsMobile()` for behavior.

### Added

- **`check:web` checks the first frame:** `/` and `/chats` without script, on
  a phone's screen and on a desktop's.

## What is slow shows in the log, and in traces (2026-12-25)

No migration. Run `bun install`: it links one new file,
`.claude/hooks/no-bare-bun.mjs`. Commit it, since CI checks the links.

### Added

- **The API logs each method's p50, p95 and reply size once a minute**
  (`callStats` in `apps/api/src/index.ts`). `quickdraw-stats` adds the lines
  up. They are logged at `info`: with `LOG_LEVEL` above it there are none.
- **Traces of each call with its database queries**, once
  `OTEL_EXPORTER_OTLP_ENDPOINT` is set (`apps/api/src/telemetry.ts`).
  `OTEL_TRACES_SAMPLER_ARG` is the share of calls to trace.
- **`docs/observability.md`** says where to look for a slow method, a slow
  call, a slow query and late live updates.
- **`docker compose --profile traces up -d traces`** starts Jaeger, to look at
  traces locally.

### Changed

- **The quickdraw packages are at 5.2.0.** The log line of a slow call now ends
  with its slowest stage (`(handler 1190 ms)`): adjust an alert that matches
  the end of the line. A slow batch of live updates logs a warning of its own.

## The admin page keeps only an administrator's own changes (2026-12-25)

No migration. Before you deploy, read the first entry if you run the MCP
server outside development and test.

### Changed

- **The MCP server checks the default grants too.** Outside development and
  test, it refuses to start with a `SERVICE_DEFAULT_ACCESS` level above
  `Read`, as the API does. `DEPLOYMENT.md` and `env.example` name the check.

### Fixed

- **The rights editor keeps only the changes an administrator made.** A save
  puts them on the user's rights as the page holds them at that moment.
  "Grant All" and "Revoke All" change only the services with a switch.
- **The rights editor lists the rights that no switch shows as on:** a level
  below `Admin`, or a service without a switch there.
- **A stored level the app doesn't know no longer blocks a save.** The server
  gives no right for one, and the next save leaves it out.
- **The admin form saves only the fields an administrator changed.** A
  save sends no other field.

## Five sign-in and access fixes the forks made (2026-12-25)

No migration. Before you deploy, read the first entry: a server whose
`SERVICE_DEFAULT_ACCESS` names a level above `Read` no longer starts.

### Changed

- **Default grants stop at `Read` outside development and test.** The API
  refuses to start with a higher level in `SERVICE_DEFAULT_ACCESS`
  (`defaultAccessProblem` in `apps/api/src/auth/config.ts`). Give a higher
  level to the users who need it, on the admin page or through
  `ADMIN_EMAILS`.

### Fixed

- **The admin form saves only the fields it shows.** An edit of a user's name
  leaves their rights as they are.
- **A sign-in stores its tokens on its own provider account.** A user's other
  accounts with the same provider keep theirs. The token's type and scope are
  stored at each sign-in too.
- **After a sign-in, the web app goes only to a path of its own site.**
- **The Discord Activity's sign-in waits 10 seconds at most for each answer
  from Discord**, and no cache keeps the token it answers.

## The sign-in page loads only what it shows (2026-12-25)

No migration, and nothing changes for the deploy.

### Changed

- **The sign-in and admin pages no longer load the app's layout,** which they
  never show. `ClientShell` loads it with `next/dynamic`, which still names
  its script in the HTML of every other page. A fork that wraps its pages in
  another layout there loads it the same way, without `ssr: false` (the
  layout would be missing from the HTML) and without `loading` (a page change
  would show it instead of the old page).
- **The code font is no longer preloaded.** Only the landing page's code
  blocks use it, and the other pages no longer fetch it. In Chromium on a
  phone, the landing page fetches it when somebody scrolls towards the quick
  start, which stays undrawn until then (`content-visibility`). On a tablet
  or a desktop the quick start is near enough to be drawn at once, and the
  font still loads with the landing page. Safari still loads it with the
  landing page on every screen. A fork that uses `--font-mono` at the top of its
  pages removes `preload: false` in `apps/web/src/app/layout.tsx`. One that
  changes the content of `QuickStart` changes the height it reserves.

### Fixed

- **The landing page's code shows in the code font.** The commands and the
  snippets fell back to the browser's own monospace font.

## Query plans no longer fill the API's memory (2026-12-25)

No migration, and nothing changes for the deploy.

### Changed

- **Prisma keeps at most 256 query plans in memory, where it kept 1,000.** It
  keeps one for every shape of query, whatever its size, and an insert of 17
  rows and one of 18 are two shapes. Large inserts of many sizes could fill a
  server's memory. A repeated query is as fast as before. The number is
  `queryPlanCacheMaxSize` in `packages/db/src/index.ts`.
- **A new chat takes at most 100 members.** `createChat` took a list of any
  length, and each length is a plan of its own. A longer list is now refused
  with `VALIDATION`; invite the others once the chat exists.

A fork bounds the lists its own callers send, and writes its large batches in
fixed steps: `.claude/rules/database-patterns.md` says how.

## Four set-up fixes the forks made (2026-12-25)

No migration, and nothing changes for the deploy.

### Fixed

- **Git ignores every environment file and the common key files.**
  `.env.dev`, `.env.prod` and `.env.temp` were not ignored, nor were `*.pem`,
  `*.key`, `*.p12`, `*.pfx`, `credentials*.json` and `service-account*.json`,
  so a new fork's first `git add -A` could commit them. `.env.infra*` and the
  examples stay tracked. `.gitignore` is a chassis file now
  (`docs/template-chassis.md`): a fork keeps these patterns and adds its own.
  A file already tracked stays tracked: `git ls-files -ci --exclude-standard`
  lists those the new patterns match.
- **A production build never comes out of a development cache.** Turbo's
  cache key for `build` and `build-storybook` now contains `NODE_ENV`, which
  `bun run build:prod` sets. The first build after this one misses the cache.
- **A refused request is one line in the API's log, not a stack trace.**
  Broken JSON or a body over 100 kB logs its status, method and path at
  `info`; an error a route throws logs at `error`, with its stack. The answer
  is `{ "error": "Bad Request" }`, the status's own words, where it was an
  HTML page. A fork registers its own routes above `app.use(errorHandler)` in
  `apps/api/src/index.ts`.
- **The menus of the admin forms have a name.** A screen reader announces the
  field's label with the menu, in the create form and in the sidebar.

## A pull request answers for its own advisories (2026-12-25)

No migration, and nothing changes for the deploy or for players.

### Changed

- **The dependency audit no longer fails a change that has nothing to do
  with it.** A pull request into `dev` fails only on the advisories it adds,
  one into `main` on every open advisory, as before, and a push on none.
  `scripts/audit.mjs` replaces `scripts/audit.sh`: a fork moves its ignored
  advisories to the list there. An entry that matches nothing any more fails
  the audit.

### Added

- **`.github/workflows/advisories.yml` audits `dev` every day.** While an
  advisory is open it fails and keeps one GitHub issue, "Open dependency
  advisories", up to date; when none is left it closes the issue. GitHub
  runs it once the file is on the default branch.

## The bench measures against the new netcode (2026-12-25)

No migration, and nothing changes for the deploy or for players.

### Changed

- **The netcode baselines are from 40 ticks a second** (`bench-baselines/`,
  label `forty-ticks`, measured on another machine than the ones before). A
  fork that measures its own changes with `bench:compare` compares them with
  the game as it is now. Compare tick times only between runs of one machine.
- **Two averages of `bench:compare` leave each client's own snake out:**
  `fidelity.shapeErrorPx.p95` and `fidelity.renderLatencyMs`. The own snake's
  shape error moves by several pixels between two runs of the same code, and
  failed a commit that changed nothing.
- **`bench:play` counts the arrival gaps over 75 ms,** 100 before. A healthy
  link has none over 75 at 40 ticks a second.
- The ledger (`docs/netcode-rd/LEDGER.md`) says what the faster netcode kept
  and what it dropped, and `HYPOTHESES.md` has four new ideas, #11 to #14.

## The other players in half the time (2026-12-24)

No migration, and nothing changes for the deploy. **Players have to reload a
game tab that was open before it:** an old page still counts 20 ticks a
second, and its snake jolts. The web app and the API go out side by side, so
while only one of them is new, the game jolts even after a reload. In a
party the host has to reload first, which ends the party; until then its
guests with a new page jolt too.

### Changed

- **The game runs at 40 ticks a second** (`GAME_TICK_RATE`, 20 before). The
  next snapshot is 25 ms away instead of 50, so a client has half as much to
  bridge. At a 100 ms round trip the others are drawn 60 ms late instead of
  130, and a turn of theirs shows after about 67 ms instead of 133 (the
  bench's `baseline-3p-100ms`, three runs on one desktop). The player's own
  snake follows the hand after 21 ms on average instead of 43 (simulated).
  The price is traffic: in a world of three, a player gets 8.5 KB/s instead
  of 4.3 and sends 10 instead of 6 (computed).
- **A client waits only as long as its own link needs**
  (`playback-delay.ts`). Every snapshot says when it was sent, so its delay
  is known, and the wait covers 98% of the delays of the last 20 seconds:
  12 ms on an even link, up to 175 ms on one that stalls. It was the average
  gap between snapshots and three times its spread, 75 ms on a perfect link.
- **A display frame sends one input message, with every step it took.** A
  page that took two steps in one frame sent two, and Socket.IO dropped the
  second. After a page hung, the message holds up to a quarter second of
  steps (`GAME_INPUT_FRAMES_MAX`). An aim travels in thousandths, which
  makes a message almost a third shorter, and the client steps by the
  rounded aim too.
- **A turn straight around goes one way.** An aim almost straight behind the
  snake is sent a little to the side it already turns to, so a server that
  is a late frame behind doesn't turn it the other way.
- **Most of the game's windows are times now, not numbers of ticks,** so
  another tick rate doesn't change what they mean: the food window, the
  input queue, the spawn and respawn times, how late a tick may come and
  still be made up for (100 ms), and others. Two are still counts: a message
  repeats its last four frames (100 ms of them now, 200 before), and a
  party's page keeps 64 snapshots.
- **The bench measures how each player sees the others**
  (`remotes.<client>.`): how late they are, how late their turns show, how
  far off their path is and how roughly they move. `bench:compare` judges
  every client on its own, and fails a metric that the candidate lost. A
  link's delay spikes come once a second on average, whatever the tick rate.

### For a fork that runs the game

- A stored snake definition (`tunables` / `snake`, at
  `/admin/definitionService`) that sets `foodSpawnIntervalTicks` or
  `npcRespawnTicks` still counts ticks, so the same number now lasts half as
  long: double it. The seeded row sets neither.
- When all of a party host's links go through the server's relay, core lets
  the host send 943,718 bytes a second. At 40 ticks that carries a party of
  12: from the 13th player on, the last to join get few snapshots or none
  (computed, not played). At 20 ticks it carried all 16.
- `bench-baselines/` is from 20 ticks a second until it is renewed, so a
  comparison with it says nothing about a change made on top of this.

## The other players where they are (2026-12-24)

No migration, and nothing changes for the deploy.

### Fixed

- **After a hidden tab, the game draws the other players at the present.**
  A world clock more than 250 ms behind jumps there instead of catching up
  at two ticks a second, which took ten times as long as the tab was
  hidden. A snake last drawn more than two seconds ago appears where it is
  instead of gliding there from where it was.
- **A snake at a wall, or one that waits for its player's first input, no
  longer shakes on a bad link.** Past the newest snapshot the client
  guesses no way along an axis on which the snake did not move between its
  last two snapshots.

## One command for CI's lint job (2026-12-24)

No migration, and nothing changes for the deploy.

### Changed

- **`bun run check:ci` is CI's lint job.** `check` now also checks
  formatting and the quickdraw and Conveyor skill links, before lint and
  typecheck. The new `check:ci` adds `knip` and `docs:check`, and CI's
  `lint-and-typecheck` job runs that one script, so the two cannot drift
  apart. The pre-push hook runs `check`.

### Fixed

- **The hook that sends agents to Conveyor's pull request tool**
  (`.claude/hooks/disallow-direct-pr.sh`) works with macOS's `grep`, gives
  its reason on stderr, where Claude Code reads it, and lets a `curl` that
  only reads a pull request pass. `.claude/settings.json` calls the hooks
  by the project's directory, so they also run from a subfolder.

## quickdraw 5.1.6 (2026-12-02)

The template on quickdraw 5.1.6 (`@fitzzero/quickdraw-core`, `-lint` and
`-skills` at `^5.1.6`, quickdraw release 2026.12.1) and
`@rallycry/conveyor-skills` `^1.0.13`. No migration, and nothing changes
for the deploy.

### Changed

- **The linked rules grew with what this template taught them.** Sign-in
  and boot fail closed (linking by a verified address only, the address an
  admin types stored unverified, the refusals to boot outside development,
  `TRUST_PROXY` as a hop count), Prisma 7's `db:generate`, the users
  service's human-only admin writes, `authProviders({ apiUrl })` and the
  access snapshot's dummy-input trap are now in the linked
  `quickdraw-*.md` rules, so this app's own rules keep only what is ours
  and point at them.
- **Lint.** The base now holds the web app's `.ts` files to the size and
  dependency budgets (components and tests stay outside them), so
  `.oxlintrc.json` drops its own copy of those overrides; the template
  config fails an `admin.contract` without its `editable` list. The app
  had no violation to fix.
- **CI checks the quickdraw links with `--strict`**: a local copy left in
  place of a linked rule or skill fails the build. The new Conveyor skills
  (`conveyor-brainstorm-review`, `conveyor-manager`, `conveyor-prune`,
  `conveyor-release-review`, `conveyor-spike`) are linked.

### Fixed

- **`next-env.d.ts` no longer dirties the tree.** Next writes it on every
  `next dev`, `next build` and `next typegen`, differently for each, so it
  is ignored rather than committed, and the web app's `typecheck` runs
  `next typegen` first (a fresh clone has none). `reset:dev` no longer
  discards it before its dirty check.
- **No `ENVIRONMENT_FALLBACK` from next-intl.** The translations provider
  names its time zone (UTC), so a build and the tests no longer log the
  fallback. The app formats its dates with the browser's own
  `toLocale*String`, so what users see does not change.

## quickdraw 5.1.5 (2026-12-02)

The template on quickdraw 5.1.5 (`@fitzzero/quickdraw-core`, `-lint` and
`-skills` at `^5.1.5`), with its chassis aligned for the forks that sync
from it: the lockfile and the dependency audit, the boot checks, the
images and the task graph, a user's delete, the lint gates, and the agent
rules. `docs/template-chassis.md` is the checklist a fork syncs by.

For the deploy:

- A migration adds an index on `messages.user_id`
  (`20261202100000_message_user_index`); `db:migrate:deploy` applies it.
- Under any `NODE_ENV` but `development` or `test` (unset and `staging`
  included) the API needs production's settings, and `TRUST_PROXY=true`
  refuses to boot.
- Both images run as `node` (uid 1000). The web image takes its
  `NEXT_PUBLIC_*` values as build arguments and refuses to build without
  `NEXT_PUBLIC_API_URL`.

### Changed

- **The lockfile and the dependency audit.** Each dependency is at its
  newest release inside its range (bun 1.3.10): `bun audit` falls from 173
  advisories to two, which `bun run audit` (`scripts/audit.sh`) ignores,
  each with its reason and its exit. Root `overrides` lift `ws`,
  `tinypool`, `effect` and `glob` onto patched releases. CI blocks on the
  audit and pins TruffleHog by commit and image version, and every deploy
  runs the secret scan.
- **quickdraw 5.1.5, the boot and the origins.** `initQuickdraw` takes
  `defaultKinds: ["user", "agent"]`, so a machine kind a fork adds stays
  out of every service until one names it. The socket rate limit keys by
  principal: one budget for a user across their tabs, none for an agent.
  GitHub signs in (`github.optional`), and the push renewal route takes
  `tokenPrecedence: "bearer-first"`. `boot.test.ts` starts the API to pin
  every refusal to boot. `init-fork.sh` swaps the template's deploy values
  for placeholders, so no fork grants the template's author Admin. A
  signed-out visitor of the admin screens is asked to sign in, and the
  error boundary sits inside the providers it reads.
- **The images and the task graph.** Both Dockerfiles prune with turbo,
  install the pruned lockfile frozen and run on a clean `node:24-alpine`,
  with a health check on the port the server listens on; CI's `images`
  job builds and starts both. `@project/db`'s build waits for
  `db:generate`, `bun run test` is `turbo test:unit test:int`, and
  Playwright is 1.64.1, the version the pod prebake installs.
- **A user's delete tells everyone who held their rows.**
  `userService.adminDelete` first removes the user's rows in every
  service through the tracked client (`deleteUserRows`): the chats only
  they were in, their memberships, messages, documents and push
  subscriptions, and the game's scores and parties. It pages through
  every chat they are in, and a chat they were the Admin of that is left
  without one gets one.
  Then it ends the user's open sockets (`configureUsers`). Every method of
  every service has an access matrix case (89 of 89).
- **knip and type-aware lint.** `bun run knip`, a CI step, finds no unused
  file, export or dependency: zero-caller modules, dead translation keys
  and unused dependencies are out. oxlint runs with type information
  (`oxlint-tsgolint`), `import/no-cycle` and `import/no-duplicates` are
  errors, and `prefer-nullish-coalescing` leaves primitives alone
  (`ignorePrimitives`), so `lint:fix` never turns an empty-string check
  into `??`.
- **Agent context and the forks' seams.** Every rules file in
  `.claude/rules/` loads only for the paths it names: the game's rules
  and the security rules loaded in every session before. `AGENTS.md`
  points other agents at `CLAUDE.md`. The game's references a game-less
  fork kept (the sign-in's and the services list's comments, the schema,
  the docs) are inside the game's markers now, its strip deletes what
  only the game used (`ttl-cache.ts`, `playwright:install`), and
  `init-fork.sh` runs knip on a carve-out. `docs/template-chassis.md` has the command
  that compares a fork with the template, and which files must match.
- **The docs say what runs now.** `DEPLOYMENT.md` gives
  `GET /auth/providers` its own rate limit (60 a minute), shows how to
  record calls and collection reads with OpenTelemetry (`otelOnCall`,
  `otelOnCollectionRead`), and points a 4.x upgrade at the codemod and its
  guide, keeping only the operator's check of the accounts 4.x linked.
  The Conveyor docs describe the bake this repo runs (a local bake beside
  a PostgreSQL sidecar, pods that boot on the baked checkout) and the
  `prepare` script that links the skills, and `docs/conveyor-tags.md`
  lists the project's service tags. The netcode loop works on branches
  from `dev`, never in a worktree.

## quickdraw 5.1.4 (2026-10-26)

The template on quickdraw 5.1.4 (`@fitzzero/quickdraw-core`, `-lint` and
`-skills` at `^5.1.4`, quickdraw release 2026.10.11): a volatile stream and
`useChannel` drop only on a real backlog, nested transactions on PGlite
(`withSavepoints`), a React-free live store (`holdStream` among its
holdings), and the admin kit's `transaction: { timeoutMs }`. Nothing to do
for the deploy.

### Changed

- **The test databases are ready for nested transactions.** Both PGlite
  clients (the tests' `setup.ts` and the bench's `server.ts`) wrap their
  adapter in 5.1.4's `withSavepoints`, as its testing rule asks, so a
  nested `tx.$transaction(...)` will run there as on PostgreSQL. Prisma
  7.4.2, which the lockfile holds, nests no transactions on either
  database (`tx.$transaction` is not a function; Prisma 7.5 adds them),
  so nothing runs differently until Prisma moves.
- **The notes on volatile drops say what 5.1.4 does.** A volatile stream
  drops a frame for a socket only while 64 wait on its connection, where
  5.1.3's Socket.IO flag dropped one whenever a write was in flight. The
  web's transport test ticks the loop one tick at a time because the
  game's loop does, not to dodge a drop. The bench's proxy, `bursty-3p` and
  `docs/netcode-bench.md` say a stall bursts the snapshots and drops none
  (`packet.gapRate` is 0 in every server scenario). The game's input wire
  says what Socket.IO's volatile flag drops (a second send in the same
  task, never for a backlog), where `useChannel` now drops only on a
  backlog.
- **The `quickdraw-5.0 finding` markers say why each still stands.**
  5.1.4's `holdStream` is React-free but needs a live store of its own
  connection, which the page's one socket cannot give, and no channel or
  event has a React-free member, so the game's wire and the party's bridge
  stay. `qd.rooms` still has no `hostOf` or `clearHost` at run time, and a
  host's own feed subscribed before `serve` still gets no seed: both are
  filed upstream as quickdraw suggestions.
- **Sign-ins tell the screens that show a user, and the clients carry
  quickdraw's mark.** `db` and `testDb` are typed `Tracked<PrismaClient>`,
  and the helpers that write take `Tracked<PrismaClient>`, or
  `TrackedTransaction<PrismaClient>` where they run inside a transaction,
  so the untracked `prisma` handed to one is a type error.
  `upsertOAuthUser` writes through the tracked client in `qd.run` (the
  kit's `onLogin` and the Discord Activity route): an address a provider
  now verifies reaches the user's subscribed sockets. A new user and its
  account are two statements in one transaction, since a nested create is
  not tracked, and quickdraw reloads a created user's grants at the flush:
  one read more per new user, and an `ADMIN_EMAILS` user's bootstrap
  grants are stored at the sign-in instead of their first connection. Two
  writes stay untracked, each saying why: a guest's create (a user made
  that moment has no subscribers) and the bootstrap admin's grants
  (`grants.ts`: every load answers a bootstrap admin those grants, so a
  reload of their sockets would change nothing).
- **A chat's delete tells whoever holds its messages that they are gone.**
  `deleteChat` and the admin screens' delete remove the chat's messages
  and memberships through the tracked client first, in the delete's
  transaction (`deleteChatRows`; on the admin screens, the kit's
  `prepare`, with 5.1.4's `transaction: { timeoutMs }`). A socket
  subscribed to one of its messages now hears it removed, where the
  database's cascade told it only that it lost access. The transaction may
  run 20 s (Prisma's default is 5 s), under the 30 s call limit;
  chatService lists `message` in its `writes`, which the API reference
  shows. With `prepare` set, every admin write of a chat runs in the
  kit's transaction, so a rename reads the row once more first.
- **The admin screens show the row a save returned.** After `adminUpdate`
  the sidebar puts the write's answer in `adminGet`'s cache
  (`adminGet.setData`) instead of reading the row again, and the page
  does the same with the row `adminCreate` returned; the list still reads
  its page again.

Nothing else moved: `check`, the API reference (`docs:check` renders the
same pages but for chatService's new `writes` entry), every budget and
the access snapshot hold as they were on 5.1.3, and Storybook's
`Disconnected` chat shows its messages as before.
The game bench measures 5.1.4 as it measured 5.1.3: a same-machine A/B of
all thirteen headless scenarios finds nothing the core moved, so the
baselines stay (`docs/netcode-rd/LEDGER.md`).

### What 5.1.4's rules say that the template does not do yet

- The game's input wire (`pageTransport.ts`, and the bots'
  `socket-transport.ts`) sends a hand-written `qd:ch` on Socket.IO's
  volatile flag, and the page's gates on the connection's `status` where
  the client rule says `isReady`. Quickdraw's `channelOf` (card
  `client-core-streams-channels-and-events-without-react-host-s`) brings
  both when it replaces the wire.
- A user's delete (`userService.adminDelete`) still leaves the user's
  memberships, messages, documents, push subscriptions and game scores to
  the database's cascade, untracked, and the `users_count_out_of_chats`
  trigger lowers their chats' `memberCount` unseen: the same rule's next
  case, which needs a `prepare` and `transaction.timeoutMs` on the user
  admin kit, `writes` on four other services' models, and the chats'
  `lastMessageAt` and `memberCount` kept right. It is its own change.

## The input queue's coasts and the bench's proxy (2026-10-25)

Written before the TypeScript game client (`apps/web/src/game/`, PixiJS)
replaced Godot later that day: the Godot client and the web's `index.pck`
named below are gone since.

### Fixed

- **The snake no longer surges and stalls once a second in live play.**
  The netcode pack's input queue (5.1.3's release) let a coast be "owed"
  when the frame it had stood in for came alone: that frame was stepped
  anyway and a later one skipped to pay for it, so a player whose input
  frames land within jitter of the server's tick (a third of real sessions,
  by Godot's 60 Hz physics loop) got a whole-step correction each way about
  once a second, 9 px folded in over 80 ms. Every coast now stands in for
  the client's next frame, which is never stepped when it arrives but
  steers the next tick (`InputQueue`, `GameWorldSim.queueInputs`). The ack
  always counts the steps, which the queue's tests assert through every
  arrival phase, jitter and clock drift, and the bench gates
  (`server.inputQueue.stepAckMismatchPerMin`, must be 0;
  `smoothness.stepCorrectionsPerMin`). The ledger has the live-game
  evidence and the browser-tier numbers.
- **The bench's latency proxy kept its FIFO promise only by luck.** A timer
  per chunk let two chunks due at the same millisecond fire in either
  order, which reordered WebSocket frames on the jittery scenarios; one
  queue and one timer per direction now. The bots and the Godot client
  also ignore a snapshot older than the newest they saw (a party's
  unordered `fast` channel can deliver one; TCP never does), instead of
  reconciling the local snake a step back and forward again. The web's
  `index.pck` is exported again (Godot 4.7.2). The netcode baselines are
  this change's sweep (label `g1b-stand-in`), with the two new metrics.

## quickdraw 5.1.3 (2026-10-23)

The template on quickdraw 5.1.3 (`@fitzzero/quickdraw-core`, `-lint` and
`-skills` at `^5.1.3`, quickdraw release 2026.10.10): peer links and host
mode for the realtime kit, `PeerLink.setLag`, and `./client/core`, which the
netcode pack's party worlds build on. Nothing to do for the deploy.

### Changed

- **The Godot client speaks 5.1.3's protocol client.**
  `godot/addons/quickdraw/quickdraw_client.gd` is quickdraw's
  `examples/godot` client at the release, copied unchanged as
  `apps/game/README.md` asks on every upgrade: peer links (`peer_link`),
  host mode (`host_of`; `send_channel` and `subscribe_stream` take a
  `room` for a host-served member), and a handshake refused `INTERNAL`
  (the server's session store down) keeps the user and connects again.
  The copy here was 5.0.0-rc.6's, and the web's `index.pck` still carried
  an older one, exported before rc.6 moved the source: it is exported again
  (Godot 4.7.2, as before), 47 to 73 kB.
- **The web's tests run on Node 25 and later.** Those versions have a
  `localStorage` of their own, undefined without `--localstorage-file`,
  which hid jsdom's: on Node 26 every unit test that rendered
  `IntlProvider` failed. `dom-setup.ts` puts jsdom's storage back, and the
  unit config loads it too. Node 24, which CI runs, was unaffected.
- **The netcode baselines are measured again** (`bench-baselines/`, label
  `core-5.1.3`), on the machine that judges the pack's netcode changes.
  Against the old ones only the sim's tick duration failed, about 0.2 ms
  p95 where they had 0.05; 5.1.2 measures the same on this machine, so the
  machine moved it, not the core (`docs/netcode-rd/LEDGER.md`).

Nothing else moved: `check`, the API reference (`docs:check` renders the
same pages), every budget and the access snapshot hold as they were on
5.1.2.

### What 5.1.3's rules say that the template does not do yet

The rules linked from `@fitzzero/quickdraw-skills` grew with 5.1.3, with
three the template did not follow yet. It follows all three since 5.1.4
(above): a helper that writes takes the tracked client by its type, a
chat's delete removes its messages and memberships through `db` first,
and an admin screen puts the row its write returned in the cache.

## quickdraw 5.1.2 (2026-10-12)

The template on quickdraw 5.1.2 (`@fitzzero/quickdraw-core`, `-lint` and
`-skills` at `^5.1.2`), the October 2026 security pack (quickdraw's own
changelog heads it `[5.1.1]`). Two notes for the deploy:

- A sign-in in flight during the deploy lands once on
  `/auth/login?error=state`: the OAuth state cookie is signed now, and its
  format changed.
- A development deploy needs `NODE_ENV=development`. quickdraw serves the
  demo-user sign-in and development credentials only under `development`
  or `test`, and the API refuses to boot with `ENABLE_MOCK_OAUTH` or
  `ENABLE_DEV_CREDENTIALS` under any other `NODE_ENV`, unset included.
  `.env.infra` sets it for `bun run dev`; the hosted dev instance's
  `pm2.config.cjs` already defaults to it. Production is unaffected.

### Changed

- **`postMessage` says it creates its row.** 5.1 refuses, when a service
  is defined, a method whose input has `id` under a form that checks
  another row. `postMessage`'s optional `id` is the one a sender makes for
  the message it creates, so it says `rowless: true`; the chat's policy
  still decides who may post. Without it, the API, the MCP server and every
  integration suite failed to start.
- **A session the server ends shows the sign-in.** When the server ends a
  session (signed out everywhere from another browser, revoked, expired)
  or refuses a connect for it, 5.1's client forgets the user and empties
  its cache. The pages that need a user and the user menu now show the
  signed-out state then (`status` "disconnected", or "refused" for
  anything but another protocol: `sessionEnded()` in `lib/auth.ts`),
  where they waited on "Connecting…" for good. The web's integration
  suite plays it, and `AuthGate.test.tsx` is the first component test on
  the mock client.
- **The chat list costs one statement more.** 5.1 makes a self list follow
  its service's policy, so "open myChats with 30 chats" reads the policy
  filter once more (5 statements, not 4).
- **The MCP server names the grants column**
  (`createDispatcher({ serviceAccessSource })`), as the API's
  `createServer` does: `serviceAccess` is a grants field by its name
  already, so nothing changes until a fork renames the column.
- **Prisma logs its warnings under `bun run dev`**, now that `NODE_ENV` is
  `development` there; every statement only with `PRISMA_LOG_QUERIES=true`.
- **The API reference is regenerated**: 5.1's pages lead with each
  member's description, list each method's MCP tool name, and say which
  services each depends on, with a graph on the index.
- **Agent skills.** `quickdraw-api-docs` (describes and the API docs) is
  linked beside the other quickdraw skills.

### Adopted from quickdraw 5.0.1 and 5.1

What the framework's own example app shows and this template did not:

- **Every contract member describes itself.** The 7 contracts, both
  collections, the game's channel and stream, and the 5 events gained a
  `describe` (what each is for: agents read a method's as its MCP tool's
  description, and the API reference leads each section with it). Lint's
  `quickdraw/require-describe` is an error here now, where the base warns.
- **Principals declare their kind.** `AppPrincipal` (`apps/api/src/quickdraw.ts`)
  is `kind: "user"` for every sign-in (`userPrincipal`: sessions, guests,
  development credentials, the push renewal route) or `"agent"` for the MCP
  server's caller, and `initQuickdraw({ kinds: ["user", "agent"] })` admits
  both. Where only a person may act, `kinds: ["user"]` refuses an agent
  acting for the user, whatever its grants: all of `pushService` (a push
  endpoint is a browser's), deleting a chat (`chatService.deleteChat`, and
  the admin screens' `adminDelete`, which deletes it too), and managing a
  user from the admin screens (`userService.adminCreate`, `adminUpdate`,
  which writes grants, and `adminDelete`). The MCP server serves none of
  those as tools, so its list names only what an agent may call. The
  access matrices pin it with agent principals, one with a service-wide
  Admin grant, and every test principal carries its kind (`user(id)`,
  `agent(id)`): a principal without one is refused everywhere.
- **The admin screens edit only what each contract lists.** Every
  `admin.contract` names its `editable` fields, which the handlers take
  from it: a chat's title; a document's title and content; a message's
  text; a game world's name (its slug is how every client finds it); a
  definition's and a user's fields as before; no field of a push
  subscription. A field added later stays read-only until it is listed.
  The kit wrote every field it showed before, so an admin edit could move
  a document to another owner, a message to another chat or author, or
  relink a world's chat. Any other field is now `VALIDATION` and shows
  read-only. Messages and documents have no `adminCreate`: each needs its
  owner or its chat and author, which no admin edit writes. An address an
  admin types for a user is stored unverified (the users service's
  `onWrite`): until a provider verifies it, it matches no `ADMIN_EMAILS`
  entry and links a sign-in only to a user nobody has signed in to yet.
  Before, an edit kept a verified user verified, so the first sign-in of
  whoever held the typed address landed in that user's account.
- **No GitHub Codespace is a web origin unless named.** Development
  admitted every `*.app.github.dev` page, and anyone can open a
  Codespace: a sign-in return, a CORS origin and a cookie origin for every
  GitHub user. A Codespace's own web app is `CLIENT_URL`
  (`scripts/load-env.sh` derives it); list another in
  `EXTRA_ALLOWED_ORIGINS`.
- **A stall watchdog** (`createServer({ stallWatchdog: true })`) logs the
  slowest methods when a handler holds the event loop.
- **An access snapshot pins who may do what.**
  `access-snapshot.int.test.ts` (`snapshotAccessMatrix`) records the outcome
  of every method, entity subscribe and collection scope of every service
  (900 cells), as callers at Admin, Moderate and Read on the rows and at
  none, a service-wide Admin and Moderate grant, an agent acting for the
  owner and one for the Admin, and anonymously, in
  `__access__/access-snapshot.int.test.ts.json`. A change that moves a cell
  fails, saying whether it opens or closes access, until
  `QD_UPDATE_ACCESS_SNAPSHOT=1` accepts it and the file is committed with
  it. The hand-written matrices stay: they state the intent per method.
  Reading the first snapshot found an agent acting for an admin creating,
  editing (grants included) and deleting users through the admin kit:
  those three methods are people's now, as above. `updateUser` still lets
  any service-wide userService Moderate grant, an agent's included, change
  a profile's name and image.

### What 5.1 protects, with nothing to change here

The signed OAuth state cookie (`__Host-qd_oauth` over HTTPS); a socket
ends when its session expires; `/auth/me`, `/auth/logout`,
`/auth/logout-all` and `/auth/guest` refuse a page outside the allowed
origins; `/qd` replies say `no-store` and `nosniff`; one socket holds at
most 10,000 rows, 1,000 collection scopes and 1,000 topic watches.
`.claude/rules/security.md` lists them.

## quickdraw 5.0.0 (2026-10-05)

The template on the released quickdraw 5.0.0 (`@fitzzero/quickdraw-core`,
`-lint` and `-skills` at `^5.0.0`, npm's `latest`). 5.0.0 is the code of
`5.0.0-rc.7` with the version changed, so nothing in the app changes: the
entries below, from "quickdraw 5.0" up, are what moving from 4.1 took and
what a fork inherits.

## quickdraw 5.0.0-rc.7 (2026-10-05)

The template on `5.0.0-rc.7`, which fixes what its move to rc.6 found in
the framework (quickdraw's findings F11.1 to F11.4). Nothing an app must
change.

### Changed

- **Ids come from the framework.** `newId()` is quickdraw's
  (`@fitzzero/quickdraw-core/client`, the same UUID with the same fallback
  for plain-http pages); the template's own `lib/ids.ts` is gone.

### Fixed

- **A message whose answer was lost no longer stays on "Checking…".** When
  the server wrote a message and told the chat before the connection
  dropped, the reconnect had nothing new to bring, and the window was never
  told the wait had ended: the bubble stayed on "Checking…" with the input
  disabled until the window was opened again (quickdraw F11.1). rc.7 ends
  it; a test here plays that case.
- **Loading the login page cannot use up sign-outs.** The provider list has
  a rate limit of its own in rc.7 (it shared the 120 per 15 minutes of
  `/auth/me` and the sign-outs: quickdraw F11.3).

## quickdraw 5.0.0-rc.6 (2026-10-05)

The template on quickdraw's last 5.0 release candidate (`5.0.0-rc.6`, npm's
`next` tag). Access is unchanged: every access matrix passes as it was. On
its own the upgrade changed no result (check, the API reference, the API,
web and bench tests all passed before any change); what follows adopts what
rc.6 adds and changes.

### Changed

- **The sign-ins are the kit's list.** quickdraw's auth routes kit serves
  `GET /auth/providers` itself (`{ providers: [{ id, name, kind }] }`, the
  sign-ins served now), so the app's own route and its
  `quickdraw-5.0 finding` marker are gone. The login page reads it with the
  client's `authProviders()` and labels each OAuth button with the name the
  API gives it ("Continue with Google"; an app's own provider names itself).
- **A message whose send lost its answer resolves itself.** Each message
  the web sends carries an id it made (a UUID, which `postMessage` accepts
  and the create keeps; an id that exists is `CONFLICT`, never overwritten,
  and server-made ids stay cuids). When the connection drops after a send
  went out, or it times out, the server may have the message: it stays,
  marked "Checking…", until the chat's next load (the reconnect's) finds it
  by that id, and shows the server's copy, or answers without it, and keeps
  it as not sent ("the connection dropped before the server answered") with
  a retry that cannot post it twice. `deleteMessage` takes either kind of
  id. A refused message's retry now runs through the send's mutation hook.
- **The session cookie works only from the web app's pages.** A REST route
  (`requireSession`: the service worker's push renewal) answers the cookie
  sent from another site's page 403, as sockets and HTTP calls already did;
  the API gives the routes and the REST route the same session store, so the
  web app's origins apply. The Discord Activity sets no cookie any more: its
  page and its Godot client sign in with the token it answers.
- **Replies carry what their schemas declare** (rc.6 sends a method's own
  output schema as declared, on every transport): every hand-written output
  already answered exactly its schema's keys, so nothing a client reads
  changed.
- **A write of an unchanged value signals again** (rc.6 withdrew rc.5's
  suppression): the writes the app repeats (the world chat's membership on
  every watch or join, a death's score, a member set to the level they
  hold) read first and write nothing when nothing changes, as their tests
  pin; nothing writes on a timer through the tracked client.
- **Game.** The Godot addon is quickdraw's rc.6 client (a comment: a
  receiver ignores what a later protocol appends).
- **Docs.** The README's quickdraw badge shows the release candidate the
  template pins (npm's `next` tag), and `DEPLOYMENT.md` says the provider
  list is the kit's and which pages may use the cookie.

## Sign-in on a hosted dev instance (2026-10-04)

What the first QA of the hosted dev deploy (`quickdraw-dev.techtree.gg`,
not production, behind a Cloudflare tunnel, demo sign-in on) found. No
access change.

### Fixed

- **The login page offers only what the API serves.** It showed Google,
  Discord and the demo user whatever the server had: Google's button led to
  a 404 on an API without Google credentials. The API now answers
  `GET /auth/providers` (`{ providers: [{ id, kind }] }`, from the same list
  the auth routes kit is given; the mock only while it is enabled) and the
  page renders a button per OAuth provider listed, the demo-user picker only
  for the mock, a notice when nothing is served, and a retry when the
  request fails. `NEXT_PUBLIC_ENABLE_MOCK_OAUTH` is gone: a flag baked into
  the bundle at build time drifts from the server. The route carries a
  `quickdraw-5.0 finding`: quickdraw 5.0.0's kit serves it itself.
- **No sign-in redirect to localhost.** With `API_URL` unset, the API built
  its redirect URIs from `http://localhost:<port>`, so the demo sign-in
  sent visitors there. A `CLIENT_URL` or `EXTRA_ALLOWED_ORIGINS` entry off
  localhost now requires `API_URL` in every `NODE_ENV`: the API refuses to
  boot and says why. Local development keeps the fallback.
- **The proxy is trusted outside production.** `trust proxy` was set in
  production only, so behind the tunnel every visitor shared the tunnel's
  address in the rate limits, and express-rate-limit logged
  `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR`. `TRUST_PROXY` (a number of hops, or
  `true`/`false`) sets it; unset, it is 1 in production and for an
  `https:` `API_URL` (logged as inferred), and off otherwise.

`DEPLOYMENT.md` has a "Hosted dev instance" section: `API_URL`,
`CLIENT_URL`, `TRUST_PROXY`, `ENABLE_MOCK_OAUTH` and which sign-ins appear.

## quickdraw 5.0 (2026-10-04)

The whole template moved from `@fitzzero/quickdraw-core` 4.1 to the 5.0
release candidate (`5.0.0-rc.5`): the server, the web app, the game and its
Godot client, the tests, CI and the docs. Everyone signs in once more
(session tokens now name their session). Upgrading a deployed 4.x
database: run the migrations, then follow "Upgrading to quickdraw 5.0" in
`DEPLOYMENT.md` (bootstrap admins sign in once through a provider that
verifies their address).

### Access changes a fork inherits

Who may do what, against 4.x (each service's access matrix pins its
methods; `docs/api` lists every method's access).

- **Narrower**
  - Invites are capped at the inviter's own level on the chat (4.x let a
    Moderate invite anyone, themself included, at Admin).
  - Chat memberships follow the sharing kit's three rules: nobody gives a
    level above their own; only an Admin changes or removes a member at or
    above the caller's own level (a Moderate manages Read members, an
    Admin anyone, other Admins included); the chat's last Admin cannot be
    removed, demoted or leave (`CONFLICT`), whoever asks.
  - `updateUser` needs the user themself or a userService Moderate grant
    (4.x let any userService grant, so every signed-in user in
    development), and answers the public profile only: no `email`.
  - A user's email counts only once a sign-in provider verified it: an
    unverified address is never stored (the user gets
    `<id>@<provider>.local`), never links another sign-in, and never
    matches `ADMIN_EMAILS`; an `ADMIN_EMAILS` row whose address no provider
    verified gets the default grants only, not the grants stored on it. A
    verified sign-in to a user someone signed in to with that address
    unverified is refused.
  - GitHub Codespaces origins are allowed outside production only (the
    sign-in's `returnTo`, CORS and cookie-authenticated sockets).
  - A chat's live row opens to its members and a chatService Admin grant
    only (4.x: any chatService grant); `memberUpdate` reaches only the
    sockets showing the chat's members (4.x: everyone subscribed, never
    revoked), and a removed member hears no more.
  - Document sharing follows the sharing kit's rules (no share above the
    caller's level, the owner never changed).
- **Wider**
  - A chat's Admins delete any message in it (4.x: its author and a
    messageService Admin grant).
  - A messageService Admin grant posts to any chat (`postMessage`) and
    opens any chat's live history (`byChat`), as it read every message
    through 4.x's admin list.
  - A chat's members open its messages' live rows (4.x: the author and a
    messageService grant).
  - Every signed-in user receives `createdAt`, `updatedAt` and `isGuest`
    of every profile (name and image as before; email and grants stay the
    user's own and a userService Admin grant's).
- **New**: `chatService.joinWorldChat` (game only) puts the caller in a
  world's chat, as `watchWorld` and `joinGame` did; the game's change topic
  is open to anyone (`watchAccess: "public"`) for the score queries.

### Changed

- **Contracts and services.** Each service is a contract in
  `packages/shared/src/contracts/` and a `qd.defineService` object in
  `apps/api`: declared access on every method, a row policy per service
  (`owner`, `jsonAcl`, `members`, `inherit`, `everyone`), tracked Prisma
  writes instead of hand-sent events, and the read/write, sharing and admin
  kits (documents are kits only; grants are edited through the admin kit).
- **Live lists** are contract collections: `byChat` (anchored on the chat)
  and `myChats` (through the `ChatMember` table, indexed by user, with a
  maintained `Chat.memberCount`), ordered by a maintained
  `Chat.lastMessageAt` column (deleting the latest message moves it back).
- **Database.** Migrations `chat_last_message_at` and `auth_route_sessions`
  (4.x sessions end; `Message.acl` goes, the author's Admin is a policy
  now), `user_email_verified` (every existing user starts unverified),
  `chat_member_count` (the count backfilled, `chat_members(user_id)`
  indexed, and a trigger that counts a deleted user's cascaded memberships
  out of their chats) and `document_acl_without_owner` (drops the owner's
  own entry 4.x wrote into each document's access list).
- **Writes that change nothing write nothing**: a repeat `watchWorld` or
  `joinGame` (the world chat's membership is written once, by the chat
  service), and a death without a new best; only the game's own writes
  change its public topic.
- **The server** is `qd.createServer` on the app's Express app (Socket.IO
  protocol 5, HTTP calls and MCP from one dispatcher) with the default
  socket rate limit; sign-in is the auth routes kit over the `Session`
  table, with `requireSession` for the app's REST routes.
- **The web app** reads through the typed client (`qd.<service>.<member>`):
  the wrapper hooks are gone, the admin screens are generic over the admin
  kit, and Storybook renders components on the mock client.
- **The game** runs on the realtime kit (an input channel gated on the
  world's room, a volatile snapshot stream, room events), and the Godot
  client speaks protocol 5; `bun run check:godot` plays two headless
  clients through an API restart.
- **Tests** run on quickdraw's test app: an access matrix per service,
  live-delta tests over real sockets, component tests against the real
  server, and committed query budgets for the chat list, a message send, a
  document share and the game's join.
- **Tooling.** Lint extends `@fitzzero/quickdraw-lint`'s template config;
  quickdraw's agent rules and skills are linked into `.claude/` by
  `@fitzzero/quickdraw-skills`, and this app's own rules were rewritten for
  5.0; `docs/api` is generated from the contracts and the services by
  `quickdraw-docs` (who may call each method; `bun run docs:generate`,
  checked in CI).

### On `5.0.0-rc.5`

The release candidate that fixed what the final review of this migration
found. Access is unchanged: every access matrix passes as it was. On its
own the upgrade changed only the generated API reference (the streams'
intro); the strict test app starts (no method's own output names a tiered
field, `tiered-field-in-output`), and lint's wider `no-raw-socket` and
`prefer-kit` find nothing.

- **Security.** A cookie-authenticated HTTP call (`POST /qd/...`) from an
  origin outside the allowed ones is refused (403), as a cookie socket is:
  the web app makes none (it calls over its socket, and its REST route
  takes `requireSession`), and tests pin the rule (allowed origin, another
  site, no `Origin`, a bearer token). The Discord Activity's best-effort
  cookie stays SameSite=Lax, now the helper's default: the Activity signs in
  with its token. `DEPLOYMENT.md` says what a SameSite=Lax cookie needs: the
  web and the API on one site (the raw `vercel.app` and `run.app` pair signs
  no socket in), or `cookie: { sameSite: "none" }`.
- **Game.** The high scores watch `{ service: ["gameScore"] }`: an edit of
  a world row changes the game's topic too, and no longer makes every score
  reader fetch them again. Admin edits of definitions reach the sim from the
  admin kit's `onCommitted`, once the edit committed (one that failed never
  does). The Godot addon is quickdraw's rc.5 client (a refused stream
  subscribe is not held, so the game no longer releases it by hand), and
  the web export is rebuilt.
- **Web.** A refused send is kept by the client, not in component state:
  `cache.addItem(..., { onRefused: "keep" })` and `useCollection().refused`,
  each with `retry()` and `dismiss()`, so it outlives the chat window. A
  join the server refuses says why and offers `useJoin().retry()`: the chat
  roster, and the game's pre-game dialog (which no longer resets the
  player's start). Storybook gives each story a provider of its own
  (`<qd.$Provider session>`), so a docs page shows every story's session.
- **Writes that change nothing** send nothing in rc.5, whatever the app
  does. The app still reads first where it must know what a write did:
  `joinWorldChat` counts a new member and tells the roster, and
  `persistScore` tells a first score from a new best; the tests that pin
  those writes sending nothing stay.

### On `5.0.0-rc.4`

The release candidate that fixed what this migration found: the findings'
workarounds are gone. What the app still does for itself, the framework
not (yet) doing it: it reads before a write that may change nothing (a
tracked write signals its topics even when it changes nothing), counts a
deleted user's cascaded memberships with a database trigger (the admin
kit's `onWrite` runs after the delete, when they are gone), and keeps one
roster room per socket (rooms are joined by methods, and nothing leaves
one when a page closes).

- **Wire.** `qd:stream` frames are positional
  (`[service, stream, scope, item]`): the Godot addon is quickdraw's rc.4
  reference client again, and the bench bots read frames by position.
- **Web.** A sent message shows at once through the mutation's optimistic
  add (`cache.addItem`, `useCollection().pending`); sign-in and sign-out use
  the client's `signInUrl`, `signOut` and `signOutEverywhere` (a refused
  sign-out now says so and stays); the gates read `isKnown`, and a
  "Reconnecting…" notice shows while `reconnecting`; the admin screens use
  `adminOf(qd, key)` and keep the grants field out of their forms
  (`showInForm: false`, the editor finds it by `kind: "grants"`); the chat
  roster is read with `useJoin` (it joins the chat's room) and arrives with
  `setData`; the game page joins its rooms with
  `useJoin`; Storybook and component tests use the mock's own provider. A
  refused send stays, with a retry and a dismiss, until the user acts on
  it.
- **Game.** The game service brings its own `onRoomLeave`; the world
  stream's seed is the current world, computed per subscriber, and checked
  in development only; the audience is `qd.rooms.size`; the high scores
  watch the service topic (the `scoreSaved` event is gone, and `/scores`
  updates live); admin edits of definitions reach the sim through the admin
  kit's `onWrite`; the Godot clock follows the hello's `server_id`.
- **Server and tests.** REST routes read `sessionOf(req)` and call services
  as `qd.caller(principal)`, with the user's grants; the world is made
  before `createServer`; the realtime tests match frames with
  `streamFrames`/`eventFrames`; PGlite workers open their database with
  `openPgliteFromTemplate`, and the web tests add `installJsdomShims()`.

## August 2026 — netcode R&D, PWA, and the move to a `dev` integration branch (2026-08-29)

### Added

- **PWA support** — installable web app plus web push. A `pushService`
  (`apps/api/src/services/push-subscription/`) stores endpoints, a service
  worker at `apps/web/public/sw.js` handles install, push, notification
  clicks and subscription renewal, and `MessageService.afterCreate` pushes
  new chat messages to members with no live socket. Push is a soft feature:
  without VAPID keys the API boots normally and every send is a no-op. See
  `docs/pwa.md`.
- **Netcode benchmark harness** — headless bot clients through a latency
  proxy produce Tier-1 scorecards (`bun run bench:netcode`), with a Tier-2
  browser run driving the real Godot client. Baselines live in
  `bench-baselines/`, comparison gating in `bun run bench:compare`, and the
  `/netcode-rd` skill runs the hypothesis loop. See `docs/netcode-bench.md`.
- **Netcode R&D results** — H1 (global world clock), H2 (snapshot
  send-timestamps with min-delay clock sync) and H3b (graceful stall
  recovery) all shipped and were ported to GDScript. H2+H3b cut cross-client
  divergence by 91-99%; H1 cut `jerkRms` 12.7% under varying frame rates.
  Verdicts are recorded in `docs/netcode-rd/LEDGER.md`.
- **`bun run reset:dev`** — one command for a clean slate: fast-forward to
  `origin/dev`, clear caches, reinstall, rebuild, migrate and seed.
- **Conveyor prebake** — `scripts/bake-setup.sh` and a reference workflow so
  agent pods start from a warm image. See `docs/conveyor-prebake.md`.
- **`@rallycry/conveyor-skills`** — shared Claude skills, kept current by
  Renovate.

### Changed

- **`dev` is the integration branch.** Feature branches merge into `dev`;
  `main` is the deploy branch. `reset:dev` fast-forwards `dev` rather than
  `main`.
- **Node 20 → 24** across the devcontainer, CI, Dockerfiles and `.nvmrc`.
- **`@fitzzero/quickdraw-core` → ^4.1.0** in every workspace.
- **`/auth/guest` returns the session token in the response body**, which a
  React Native client needs (no cookie jar). The web client keeps using the
  cookie. The port path is written up in `docs/react-native.md`.

### Fixed

- Claudespace pods boot into a working dev environment: the dev role and
  databases are provisioned by a sidecar superuser over TCP, and the
  dev-hosted API runs non-production so mock auth stays available.

## quickdraw-core 4.0 migration + collections demo (2026-07-28)

Migrated to `@fitzzero/quickdraw-core` ^4.0.0 and made the template the
reference demo for the collection-subscription primitive (core RFC 0001 —
this repo is Phase 3). Every hand-maintained live list is gone: no
`staleTime: 0` refetching, no mirror room events, no `useState` merge/dedupe.

### Added

- **`chatService` `myChats` collection** — scope = _user id_, exercising the
  `string[]` fan-out (one chat row lands in every member's scope).
  `createChat`/`updateTitle` emit deltas automatically through the CRUD trio;
  membership writes (invite/remove/leave) and `deleteChat` go through the
  manual choke points (`refreshMyChatsItem`, `emitCollectionRemove` — see the
  cascade-delete comment on `deleteChat`). Snapshots return membership `ids`,
  so reconnecting clients prune chats deleted while they were offline.
- **`messageService` `byChat` collection** — scope = chat id, unbounded
  history (`ids` deliberately omitted): fully automatic `added`/`removed`
  deltas from the trio, cursor pagination via the subscribe event.
- **Client**: `useMyChats()` (one live subscription shared by the sidebar nav
  and the /chats page) and `ChatWindow` on
  `useCollection("messageService", "byChat", chatId)` with a real
  "Load older messages" control (`loadMore`/`hasMore` — the old page
  hardcoded pageSize 50 with no paging). `ChatSidebar`'s member roster now
  demonstrates `invalidateOn: ["chat:memberUpdate"]` for query-shaped reads.
- **Write lifecycle hooks demo**: `MessageService.afterCreate/afterDelete`
  call `chatService.refreshMyChatsItem`, keeping `lastMessageAt` (and sidebar
  ordering) live across services.
- **Typed room events**: `QuickdrawEventMap` augmentation in
  `packages/shared/src/types/events.ts` (`chat:memberUpdate`); shared room
  helpers now wrap core's, including `collectionRoom`.
- **`services/shared/` helpers** — `requireAuth`/`requireEntity` guards,
  `parsePagination`/`cursorPageArgs`/`sliceCursorPage`, zod schema builders —
  consumed by the services, upstream candidates (core RFC 0002 §3.4).
- **MCP server wired**: root `.mcp.json` runs the existing
  `apps/api/src/mcp-server.ts` scaffold through `scripts/load-env.sh`
  (build first: `bun run build`); `bun run mcp` from `apps/api` for manual runs.
- **`collections.int.test.ts`**: 10 integration tests pinning the server
  contract — delta propagation to a second client (automatic + choke-point +
  cross-service paths), scope ACL denials, and the reconnect re-snapshot
  `ids` prune for rows deleted while disconnected.

### Changed

- `@fitzzero/quickdraw-core` ^3.7.0 → ^4.0.0 (UPGRADE-PROMPT Part 1):
  - All four services declare wire DTOs (`TDto` + `toDto`) — `emitUpdate`
    casts are gone and `SubscriptionDataMap` finally tells the truth (ISO
    dates on the wire). Deletes route through `this.delete()` for the
    framework tombstone.
  - Socket auth reshaped into the `createQuickdrawServer` hook contract:
    `createSocketAuth({ prisma, getServiceNames })` returns
    `{ authenticate, loadServiceAccess }`. Production runs the hooks in a
    local middleware (it owns its Express app for OAuth); the integration
    test server now IS `createQuickdrawServer` with the same hooks against
    the test DB. `auth:info` gains `principalType` and is emitted for
    anonymous sockets; user-room joins moved to the connection handler.
  - Admin types: web hooks import the canonical 4.0 shapes from core instead
    of redeclaring them.
  - Rate limiter subscription exemptions fixed: `excludeEvents` is
    exact-match, so the list is built from registered services (the old
    `["subscribe", "unsubscribe"]` matched nothing) and covers the new
    collection subscribe events.
  - Services call `verifyAllMethods([...])` at construction.
- `.claude/rules/` refreshed: collections as THE live-list pattern +
  lifecycle hooks + two-tier emit model (service-architecture),
  `useCollection` as the default list tool + legacy patterns called out
  (client-patterns), collection test recipe (testing-patterns), MCP + auth
  hooks + `verifyAllMethods` (api-conventions).

### Removed

- `listMyChats` / `listMessages` methods (collection snapshots replaced
  them), the `chat:message` compensation event, `useRecentChats`, the unused
  `ChatList` component, and the local `serviceRoom`/`userRoom`
  implementations (now core re-exports).

### Follow-up (upstream)

Core 4.0 friction found while building the demo — cascade-delete vs async
`resolveScopeId`, `createQuickdrawServer` extensibility, double `toDto` per
write, and more — is written up in `docs/FOLLOW-UP-core-4.0.md`.

## Template Modernization (2026-06-09)

Back-ported conveyor's production improvements via quickdraw-core 3.7 and
refreshed the template end to end.

### Added

- **Mock OAuth dev login** — "Continue as demo user" runs a real OAuth code
  flow served by the API itself (core 3.7 `registerMockOAuthProvider`) with a
  seeded-user picker. Hard-blocked in production (boot refusal + request-time
  checks). `bun run db:seed` creates admin/moderator/user demo accounts.
- **Session cookies + REST auth** — logins set an httpOnly session cookie;
  sockets authenticate via token or cookie; `requireAuth` REST middleware with
  session revocation.
- **API hardening** — helmet, origin-validated CORS (CLIENT_URL +
  EXTRA_ALLOWED_ORIGINS + codespaces), rate-limited auth routes, trust proxy,
  raw-body capture, production hard-blocks for dev flags.
- **Dual-mode test infrastructure** — integration tests run on in-memory
  PGlite locally (fingerprint-cached template, no PostgreSQL) and real
  PostgreSQL with per-worker database clones in CI; unit/integration lanes
  (`test:unit` / `test:int`); test factories.
- **Initial Prisma migration** + `migrate-check` CI job (schema drift fails PRs).
- **Env layering** — `scripts/load-env.sh`: checked-in `.env.infra` → optional
  secrets hook → `.env.local`.
- **CI/CD** — rewritten ci.yml (migrate-check, cached lint/typecheck/build,
  2-shard tests) + parameterized deploy.yml (TruffleHog → Cloud SQL migrate →
  Cloud Run API → Vercel web).
- **Conveyor readiness** — `.devcontainer/conveyor/` devcontainer with
  postgres + bun, auto-setup (install → migrate → seed).
- **Claude Code config** — CLAUDE.md, path-scoped `.claude/rules/`, hooks
  (disallow bare `bun`, conveyor PR workflow guard).
- **Utilities** — GCP-format logger + `createServiceLogger`/`errorMeta`,
  `validateRequest` (zod), `TTLCache`, `slugify`, shared room helpers
  (`serviceRoom`/`userRoom`); optional at-rest OAuth token encryption.

### Changed

- `@fitzzero/quickdraw-core` ^3.1 → ^3.7; OAuth flows rebuilt on core
  providers with a shared callback helper; google login button added.
- Oxlint strictness: correctness/suspicious/pedantic all deny; custom
  quickdraw rules (cross-service mutations, raw room strings, raw socket
  calls, raw MUI strings) enforced as errors.
- `packages/db`: explicit pg Pool with error handler (Prisma 7 adapter).

### Removed

- `.serena/`, `.cursor/`, `.pnpm-store/`, `pm2.config.js`, stale pnpm-based
  vercel.json. Serena docs replaced by `.claude/rules/`.

### Follow-up

- Conveyor itself can adopt core 3.7 and delete its local copies of
  validate-origin, session-cookie, rest-middleware, encryption, express rate
  limits, and the test-DB machinery (now in
  `@fitzzero/quickdraw-core/server/testing/prisma`), passing its custom origin
  and room patterns via the new options.

## Pre-Template Audit Improvements (2026-01-11)

### quickdraw-core Enhancements

#### Automatic Logging Middleware ✅

- Added configurable method logging to `ServiceRegistry`
- Logs all service method calls, success/failure, timing, and errors automatically
- Opt-in configuration via `methodLogging` option
- Captures ~95% of logging needs without manual intervention
- **Location:** `quickdraw/src/server/ServiceRegistry.ts`

#### Environment Validation Helper ✅

- Created `validateEnv()` utility for startup validation
- Supports production-only enforcement
- Provides `requireEnv()` for individual variable access
- Fails fast if required environment variables are missing
- **Location:** `quickdraw/src/server/utils/env.ts`

#### Graceful Shutdown ✅

- Built into `createQuickdrawServer()`
- Handles SIGTERM and SIGINT signals
- Closes Socket.io connections gracefully
- 10-second timeout with force exit fallback
- **Location:** `quickdraw/src/server/createServer.ts`

### Template Hardening

#### Deployment Configurations ✅

- **API Dockerfile:** Multi-stage build with health checks
- **Web Dockerfile:** Next.js standalone output for optimal size
- **PM2 Config:** Production-ready process management
- **Docker Compose:** Self-hosted deployment option
- **Location:** `apps/api/Dockerfile`, `apps/web/Dockerfile`, `pm2.config.js`

#### Input Validation ✅

- Added Zod schemas to all service mutations:
  - ChatService: 8 methods validated
  - MessageService: 3 methods validated
  - UserService: 1 method validated
- Content length limits (10KB for messages, 100 chars for titles)
- CUID validation for all IDs
- **Locations:** `apps/api/src/services/*/index.ts`

#### Security Improvements ✅

- JWT secret validation (fails in production if not set)
- Production environment variable validation
- Database connection pooling configured
- **Locations:** `apps/api/src/auth/jwt.ts`, `apps/api/src/index.ts`, `packages/db/src/index.ts`

#### Client Error Handling ✅

- React Error Boundary component
- Integration points for Sentry/LogRocket
- Development vs production error display
- **Location:** `apps/web/src/components/common/ErrorBoundary.tsx`

#### Code Quality ✅

- Resolved TODO comments
- Documented eslint-disable reasons
- No remaining technical debt

### Documentation

#### Deployment Guide ✅

- Comprehensive guide covering 3 deployment options:
  1. Vercel (web) + GCP Cloud Run (API)
  2. Docker Compose (self-hosted)
  3. PM2 on VPS
- Database setup instructions
- Health check configuration
- Monitoring recommendations
- Security checklist
- Troubleshooting guide
- **Location:** `DEPLOYMENT.md`

#### API Documentation Generator ✅

- Auto-generates markdown docs from service definitions
- Extracts method signatures, Zod schemas, access levels
- LLM-friendly format
- Run with: `pnpm docs:generate`
- **Location:** `scripts/generate-docs.ts`

### Breaking Changes

None - all changes are backwards compatible.

### Migration Guide

#### For Existing Projects

1. **Update quickdraw-core** (if using linked version):

   ```bash
   cd quickdraw
   pnpm build
   ```

2. **Add environment validation** (optional but recommended):

   ```typescript
   import { validateEnv } from "@fitzzero/quickdraw-core/server";

   if (process.env.NODE_ENV === "production") {
     validateEnv({
       required: ["DATABASE_URL", "JWT_SECRET", "CLIENT_URL"],
     });
   }
   ```

3. **Configure method logging** (optional):

   ```typescript
   const registry = new ServiceRegistry(io, {
     logger,
     methodLogging: {
       enabled: true,
       logPayloads: false, // Set true to log request data
       logResponses: false, // Set true to log response data
     },
   });
   ```

4. **Add Zod schemas** to your service methods:

   ```typescript
   import { z } from "zod";

   const myMethodSchema = z.object({
     id: z.string().cuid(),
     title: z.string().min(1).max(100),
   });

   this.defineMethod("myMethod", "Read", handler, {
     schema: myMethodSchema,
   });
   ```

### New Scripts

- `pnpm docs:generate` - Generate API documentation
- Deployment scripts documented in `DEPLOYMENT.md`

### Configuration Changes

#### Environment Variables

New optional variables:

- `DB_POOL_MAX` - Maximum database connections (default: 20)
- `DB_POOL_MIN` - Minimum database connections (default: 5)

#### Next.js Configuration

Added standalone output mode for Docker:

```javascript
output: "standalone";
```

### Files Added

- `DEPLOYMENT.md` - Production deployment guide
- `CHANGELOG.md` - This file
- `pm2.config.js` - PM2 process manager configuration
- `apps/api/Dockerfile` - API containerization
- `apps/api/.dockerignore` - Docker build exclusions
- `apps/web/Dockerfile` - Web containerization
- `apps/web/.dockerignore` - Docker build exclusions
- `apps/web/src/components/common/ErrorBoundary.tsx` - Error handling
- `scripts/generate-docs.ts` - Documentation generator
- `quickdraw/src/server/utils/env.ts` - Environment validation

### Files Modified

- `quickdraw/src/server/ServiceRegistry.ts` - Added logging middleware
- `quickdraw/src/server/createServer.ts` - Added graceful shutdown
- `quickdraw/src/server/types.ts` - Added methodLogging options
- `quickdraw/src/server/index.ts` - Exported new utilities
- `apps/api/src/auth/jwt.ts` - Added JWT secret validation
- `apps/api/src/index.ts` - Added environment validation
- `apps/api/src/services/*/index.ts` - Added Zod schemas
- `apps/web/next.config.js` - Added standalone output
- `apps/web/src/app/layout.tsx` - Added ErrorBoundary
- `packages/db/src/index.ts` - Added connection pooling
- `env.example` - Added pool configuration options
- `.gitignore` - Added PM2 logs exclusion
- `package.json` - Added docs:generate script
- `README.md` - Added deployment guide reference

### Testing

All changes have been validated:

- ✅ No linting errors
- ✅ TypeScript compilation successful
- ✅ Backwards compatible with existing code
- ✅ Graceful shutdown tested
- ✅ Environment validation tested
- ✅ Zod schemas validated

### Next Steps

1. Test deployment to your chosen platform
2. Configure error logging service (Sentry/LogRocket)
3. Set up monitoring and alerts
4. Run `pnpm docs:generate` to create API documentation
5. Review security checklist in `DEPLOYMENT.md`

---

**Status:** ✅ Production-ready template

All planned improvements have been implemented and tested. The template is now ready for cloning and use in new projects.
