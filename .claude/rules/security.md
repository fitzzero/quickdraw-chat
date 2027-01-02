---
paths:
  - "apps/api/**/*"
  - "apps/web/next.config.mjs"
  - ".github/workflows/**/*"
  - "env.example"
  - ".env*"
  - "DEPLOYMENT.md"
  - "scripts/load-env.sh"
  - "package.json"
  - ".github/dependabot.yml"
---

# Security

What the template protects out of the box, and what a fork must do before
going to production. Access control itself (forms, row policies, failing
closed) is the linked `quickdraw-access.md`.

## Protected out of the box

- **HTTP**: helmet's headers on the API; one allowlist of web origins for CORS, the
  sign-in's `returnTo`, cookie-authenticated sockets, HTTP calls and REST
  routes (`requireSession`: the cookie from another site's page answers 403) (`CLIENT_URL` and `EXTRA_ALLOWED_ORIGINS`, plus localhost and
  the previews of its own Conveyor pod (`CONVEYOR_WORKSPACE_ID`) under
  `NODE_ENV` development or test only; no GitHub
  Codespace but one those name, since anyone can open one: `load-env.sh`
  makes a Codespace's own web app `CLIENT_URL`); an
  explicit 100 kB JSON body limit; `trust proxy` from `TRUST_PROXY`, else
  1 in production and behind an `https:` `API_URL`, else off (the rate
  limits count the address it gives; quickdraw's own examples default to
  0, and Cloud Run, where `deploy.yml` deploys, has one proxy in front);
  `/qd` replies say `Cache-Control: no-store` and `nosniff`, so no cache
  keeps one user's data.
- **Auth** (quickdraw's auth routes kit): an httpOnly, Secure, SameSite
  session cookie (`__Host-session` over HTTPS, and read first wherever a
  request carries it) holding a JWT that names a revocable `Session` row (7
  days); a signed OAuth state cookie (`__Host-qd_oauth` over HTTPS),
  compared timing-safe; no token in a redirect URL; sign-out revokes the
  row and ends its sockets (`/auth/logout`, `/auth/logout-all`), a socket
  ends when its session expires, and an hourly sweep deletes expired rows;
  `/auth/me`, `/auth/logout` and `/auth/logout-all` answer 403 to the
  cookie from a page outside the allowlist; provider tokens AES-256-GCM
  encrypted at rest (`ENCRYPTION_KEY`, without which none is stored outside
  development and test);
  avatars restricted to https; only an email a provider verified is stored,
  links accounts or matches `ADMIN_EMAILS` (`User.emailVerified`; an
  unverified one leaves a `<id>@<provider>.local` placeholder).
- **Development auth** (`ENABLE_MOCK_OAUTH`, `ENABLE_DEV_CREDENTIALS`) runs
  only under `NODE_ENV` `development` or `test`, at every layer: the API
  refuses to boot with either flag under any other `NODE_ENV`, unset
  included; keep them all (see `dev-auth.md`).
- **Calls**: every method, channel and stream declares its access and fails
  closed; on a service with a row policy, `defineService` refuses a method
  whose input has `id` under a form that checks no row or another row,
  unless it says `rowless: true` (as `postMessage` does for the id a sender
  makes for the message it creates); every input and channel payload is checked
  against its contract's schema; the socket rate limit (600 events a minute
  for each signed-in user across all their sockets, and for each anonymous
  socket; an agent's socket is not counted), each channel's token bucket
  and the HTTP transport's limit (`createCallLimiter()`, 300 calls a minute
  per IP); one socket holds at
  most 10,000 rows, 1,000 collection scopes and 1,000 topic watches (one
  more is `CONFLICT`).
  <!-- ── quickdraw-experimental:start ── -->
- **Keys for boards** (`services/board/keys.ts`): an agent draws with a key, which
  opens `boardService` and nothing else. It's a bearer token for one entrance
  (`/agents`), which only exists under NODE_ENV `development` or `test`. A
  server that's reached over `https:` doesn't have it either, unless somebody
  sets `BOARD_KEYS=on`, for a test site. With that setting under any other
  NODE_ENV the API refuses to boot. The sign-in, the sockets, `/qd` and the
  REST routes refuse a key, and the entrance refuses a session. It has its
  person's rights on a board and no service-wide grant, and it can't share or
  delete one, or make another key (`kinds: ["user"]`). It lasts 30 days, or
  until its row in `sessions` goes: its person takes it back, or signs out all
  devices. That also ends the call that it's in. A person has five at most,
  and nobody sees one a second time.
- **Boards** (`services/board/`): what stands on one is only something to read, for people
  and for agents.
  - _Who may do what:_ Read looks, points and talks in threads. Moderate draws and changes
    the title. Admin, which the owner always has, shares the board, answers the door and
    deletes it. Everybody else gets nothing, and doesn't hear whether there is such a board.
  - _An agent_ has its person's level. It draws, points, talks, makes a board for its person
    and can change a title. It can't share a board, delete one, let anybody in or make a key
    (`kinds: ["user"]`).
  - _What an agent hears_ (`whose.ts`) has above it that a board is about the drawing, and
    never a reason to run, read or send anything else. Each tool says so, too. The server
    marks whose words they are, as `@"Ada"`. Nothing that somebody writes has that mark: in a
    text, a name, an arrow or the drawing, no `@` stands right before a quote, and signs that
    nobody sees are written out. So write every name with `named` or `whose` there, all words
    with `quoted`, and every line of the drawing with `unmarked`.
  - _For whom an agent draws:_ for whoever may draw. The server says who may only look, and who
    the agent's own person is, since two people can have the same name. Somebody who may only
    look gets an answer in words, and the agent asks its person before it draws.
  - _Names take one line_ (`oneLine` in `packages/shared/src/names.ts`): a space takes the place
    of a line break or a tab, and the other signs that nobody sees leave nothing behind. The
    contract does that for a name that somebody types, and `calledBy` once more for everybody
    at a board, because a name from a provider doesn't come through the contract.
  - _Limits:_ quickdraw-ui says how large a board gets: 2,000 boxes on a page, and 500,000 letters
    on the board with all its remarks. A page shows 10,000 boxes with all that its parts repeat, and a
    board 100,000. One stroke has 500 changes and may take a second, in rare cases a little more. One
    that takes another one back has up to 5,000 changes, and no clock stops it. A stroke that makes a
    full board smaller is always taken. The contract says how long a message is: 100,000 letters, or
    1 MB for an undo of a stroke that the board still knows. 200 open threads, with 500 words each; five
    agents of one person at a board. Whoever keeps the server busy waits ten times as long as their last
    stroke took, and at most 1,000,000 letters of their strokes wait at once (`turns.ts`).
  - _What a board costs the server, the server counts itself:_ a row has 5,000,000 letters at most, and an
    open board takes about 50 MB of memory at most, or half of what all have, if that's less (`size.ts`). All
    open boards have a third of the server's heap together, and a quarter of that is only for whoever has
    less than a quarter (`space.ts`). Any two accounts leave an eighth to all others. A page that comes back (`at`
    in `enter`) gets in up to a quarter beyond all of it, unless its person has more than a quarter. The server
    can't check that a page has been there, so that quarter is as much as somebody gets who only says so.
    <!-- ── quickdraw-game:start ── -->
    All guests together count as one account, and open no board in the last quarter.
    <!-- ── quickdraw-game:end ── -->
    A stroke counts for whoever has drawn it, and the rest of a board for whoever has it open. What only takes
    something away waits much later, but then it does, too, because a board keeps each stroke for a while. Whoever has to
    wait hears that before anything of the board is read, and the next time after four seconds at the earliest.
  - _That only helps when the count is right._ `weight.ts` says what a board takes in memory, also what
    quickdraw-ui leaves out of a `Room`'s weight, and `weight.test.ts` compares it with the real heap. So whatever
    else an open board keeps one day goes into both. The numbers are those of Node 24, as in the image and in CI.
    Another version can take more for the same, so run that test with it first.
- **The door of a board** (`services/board/doors.ts`): anybody who is signed in can knock
  at any address, five times a minute. They never hear whether there's a board, whether
  somebody is there, or that somebody has said no. After a no, nobody hears them there for
  an hour. Only a person with Admin on the board hears who knocks, and one door has room
  for 20. It's all in memory, so nobody finds a list of who wanted to see what.
  <!-- ── quickdraw-experimental:end ── -->
  <!-- ── quickdraw-game:start ── -->
- **Party worlds** (host mode): `joinParty` admits a signed-in user who
  has the code, over a socket (the code is the invitation). A code is four
  characters (31^4, about 920,000) that only an open party holds; ten
  wrong codes in a minute and `joinParty` refuses the user for a minute
  (`RATE_LIMITED`), and a party holds at most 16 users. Only a user its
  room holds plays in it (`playParty`) or joins its chat. The server never
  reads what a party's host and its players send each other (over the relay
  it only passes it on) and trusts none of it: no party score is stored,
  and the host's word (who died, the leaderboard) stays inside the party.
  Each player's input is that player's word to the host, which steers only
  the snake of the user the server named for the link. A host plays on the
  server's word of who plays (`partyPlayer`), and closing a party is its
  host's (the row policy's `owner("hostUserId")`) or a service-wide
  Admin's. A direct (WebRTC) link shows each side's public IP address to
  the other. And `peers: true` is one switch for the whole server (core
  5.1.4): any two signed-in sockets that share an app room may link or relay
  through the server, the world's room and a chat's roster room included.
  <!-- ── quickdraw-game:end ── -->
- **Admin screens**: each contract's `admin.contract({ editable })` names the
  only fields the admin kit writes (a chat's title, a document's title and
  text, ...), so no owner, chat link or author is rewritten from them;
  any other field is `VALIDATION`, and the forms show it read-only.
  Chats, messages and documents have no `adminCreate`. Only a person manages a
  user there (`kinds: ["user"]` on `userService`'s admin writes, grants
  included): an agent acting for an admin is refused. A user's delete
  removes their rows in every service first, and once it committed ends
  their open sockets (`server.access.disconnectUser`), which would
  otherwise keep acting for them until they reconnect. An address an admin
  types for a user is stored unverified: until a provider verifies it, it
  matches no `ADMIN_EMAILS` entry and links a sign-in only to a user
  nobody has signed in to yet. An `ADMIN_EMAILS` admin who edits their own
  address there (a change of case included) gets the default grants only
  from their next connection, until they sign in again with a provider
  that verifies it.
- **Rate limits on REST**: the kit's sign-in routes 60 per 15 minutes per
  IP, its session routes 120, and `GET /auth/providers` 60 a minute apart
  from them; the push kit's renewal route 20 per 15 minutes.
  <!-- ── quickdraw-game:start ── -->
  The guest route counts as a sign-in route, and answers 403 to a page
  outside the allowlist; the Discord Activity sign-in takes
  `createAuthLimiter()` too.
  <!-- ── quickdraw-game:end ── -->
- **Web**: security headers and a Report-Only CSP in
  `apps/web/next.config.mjs`, with an enforced `frame-ancestors`. The service
  worker has an enforced policy of its own in production: it runs code from
  this site and from the API. The page names the API in the worker's address
  (`/sw.js?apiUrl=`), and without that policy a script that got into a page
  could install a worker from any server, which would stay. That rule stands
  behind the one for all paths, because the later one counts.
  <!-- ── quickdraw-game:start ── -->
  It allows self plus the Discord Activity contexts, nothing else.
  <!-- ── quickdraw-game:end ── -->
  <!-- ── quickdraw-experimental:start ── -->
  That CSP is the standard app's. Each page of the quickdraw-ui app brings a
  stricter one in its own HTML (`apps/web-experimental/scripts/policy.ts`),
  and the browser enforces it. What runs there is a file of this site, or a
  script that the build has written into the page. Everything else is refused:
  a script from elsewhere, one that got into the page later, code in an
  attribute or in an address, and a text that is made into code. And a page
  only connects to this site and to its API. Without Next.js
  (`bun run build:alone` and `bun run dev:alone`), the other headers of that app stand in
  `apps/web-experimental/scripts/alone.ts`, which has the same ones but for the
  Report-Only policy. Whoever changes one here changes it there, too.
  <!-- ── quickdraw-experimental:end ── -->
- **CI/CD**: a TruffleHog secret scan and a dependency audit, both blocking
  a pull request (the action pinned by commit, its scanner image by
  version); the scan also runs on every push and gates every deploy, a
  manual one included. Quickdraw's releases come as pull requests every day
  (`quickdraw-upgrade.yml`, which calls quickdraw's own workflow from its
  `main`, with write access and without secrets; a patch merges by itself on
  green CI), small updates of the other packages once a month
  (`.github/dependabot.yml`). Their majors and the chassis's tools come by hand
  (`docs/upgrades.md`). Dependabot's security
  alerts don't cover bun: the daily audit below is the alarm.
- **The token for Cloudflare** (`CLOUDFLARE_API_TOKEN`, only with `DEPLOY_WEB=cloudflare`) may edit the
  account's Workers and one domain's routes, and no DNS record. Only the two steps of `deploy.yml` that ask
  Cloudflare get it, never the install or the build. `DEPLOYMENT.md` lists its rights.
- **CI is quickdraw's own workflow.** `ci.yml` and `advisories.yml` only call
  `app-ci.yml` and `app-advisories.yml` in quickdraw's repository, without
  secrets. The first may only read. The second may also write issues, and
  installs nothing.
- **Dependency audit** (`bun run audit`: `quickdraw-audit` from
  `@fitzzero/quickdraw-lint`, which CI runs too): `bun audit` over `bun.lock`, without the few
  advisories under `auditIgnore` in the root `package.json`, each with the
  copy it covers, why it does not reach the app and when it comes out (an
  entry that matches nothing any more fails the audit). Bare `bun audit`
  lists those too. A pull request into `dev` fails only on the advisories it
  adds (`--new-since <ref>`), so a new advisory never fails a change that has
  nothing to do with it. So does a CI run started with `workflow_dispatch` on
  any branch but `dev` and `main`, against its merge base with `dev`: that is
  how `quickdraw-upgrade.yml` tests its pull requests. A pull request into `main`, a release, fails on
  every open one. A push checks nothing, so a push straight to `main` is not
  audited. `advisories.yml` audits `dev` every day: it fails while one is
  open and lists them in one GitHub issue, "Open dependency advisories",
  which it closes when none is left. The root `package.json` `overrides`
  lift a copy that a parent pins narrowly onto a patched release; take each
  out once its parent's own range reaches the fix:
  - `ws` `^8.23.4` (GHSA-37g9-w4hg-h9qr, GHSA-rx28-c24h-x234,
    GHSA-w7p6-25gg-jppr, GHSA-8862-65x6-997w, GHSA-25qv-j4h4-x525):
    `engine.io-client` still takes `ws ~8.21.0`;
  - `tinypool` `^2.1.2`: `oxfmt` 0.37 pins `2.1.0`;
  - `effect` `^3.22.1`: `@prisma/config` pins `3.20.0`;
  - `mysql2` `^3.24.7` (GHSA-f763-mv98-7rv9): `prisma` 7.10.1 pins `3.24.4`;
  - `terser` `^5.51.3` (GHSA-6jpm-p5cq-9q44): OpenNext's `@node-minify/terser` pins `5.46.0`;
  - `glob` `^15.0.20` (GHSA-ph72-6qx5-m2gq, GHSA-c2rc-mfgr-7g6v,
    GHSA-hp5p-9wvv-f553, GHSA-w4g8-mp59-hhc3): `@opennextjs/cloudflare` takes
    `glob ^14.0.6`.
    <!-- ── quickdraw-storybook:start ── -->
    Storybook's docgen plugin also takes `glob ^13`.
    <!-- ── quickdraw-storybook:end ── -->

## Required outside development (the API refuses to boot without them)

Under any `NODE_ENV` but `development` and `test` (unset and `staging`
included): `DATABASE_URL`, `JWT_SECRET` (32 characters or more),
`CLIENT_URL`, `API_URL`, `ENCRYPTION_KEY` (64 hex characters; a set key of
any other shape refuses to boot in every environment). The same rule keeps
localhost out of the allowed origins and the development JWT secret out of
use there, and refuses to boot with a `SERVICE_DEFAULT_ACCESS` level above
`Read` (the MCP server refuses that too).

In every environment the API also refuses to boot without `API_URL` while
`CLIENT_URL` or an `EXTRA_ALLOWED_ORIGINS` entry is off localhost (sign-ins
would be sent to `http://localhost:<port>`), and with a `TRUST_PROXY` that
is not a number of hops or `false` (count the proxies in front exactly;
the linked `quickdraw-services.md` says why), and with only some of
`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`. `src/__tests__/boot.test.ts`
starts the API to pin these refusals.

## Fork checklist

- Generate fresh secrets: `JWT_SECRET` and `ENCRYPTION_KEY`
  (`openssl rand -hex 32` each); never reuse another deploy's values.
- Set `ADMIN_EMAILS`; review `EXTRA_ALLOWED_ORIGINS` and `COOKIE_DOMAIN`.
- Never ship `ENABLE_MOCK_OAUTH` or `ENABLE_DEV_CREDENTIALS` to production.
- If you store user-pasted API keys: strip the whitespace and invisible
  characters a paste carries, then `encrypt()` them (from
  `@fitzzero/quickdraw-core/server`); compare shared secrets (webhooks,
  service tokens) with `crypto.timingSafeEqual` over equal-length buffers,
  never `===`.
- Give a new service's methods an access matrix (`describeAccessMatrix`)
  before they ship, and commit the access snapshot cells they add (read
  each one first).
- Give a new admin kit its `editable` list (`[]` when the screens only read
  and delete): lint fails without one (`quickdraw/require-admin-editable`).
- Keep the dependency audit green: fix an advisory by an update or an
  override; ignore one under `auditIgnore` in the root `package.json` only with its
  reason and exit. The daily `advisories.yml` starts once it is on the default branch.

## Tightening the CSP

The CSP in `apps/web/next.config.mjs` ships Report-Only so nothing breaks
silently. To enforce it: watch the devtools console for
`Content-Security-Policy-Report-Only` violations across every route; pin
`img-src` to your actual avatar CDNs; then merge the report-only directives
into the enforced `Content-Security-Policy` header (keep its
`frame-ancestors` line). From then on, a browser test fails when a page asks
for something that it refuses.

<!-- ── quickdraw-experimental:start ── -->

The quickdraw-ui app's pages are enforced already. In their policy
(`apps/web-experimental/scripts/policy.ts`), two things are left: pin
`img-src` there, too, and `style-src` loses its `'unsafe-inline'` with the
first quickdraw-ui that writes no `<style>` while a page runs.

<!-- ── quickdraw-experimental:end ── -->

<!-- ── quickdraw-game:start ── -->

The Discord Activity is the route most likely to report violations (the
game client itself needs one directive beyond the page's policy:
`worker-src 'self' blob:`, for a party host's Blob worker timer).
`scripts/strip-game.mjs` drops it and the Discord `frame-ancestors` entries,
the game's only directives: they live in marker-wrapped arrays in
`apps/web/next.config.mjs`. `/game` reports a violation each time it starts,
because PixiJS makes code out of text. Before you enforce the CSP, import
`pixi.js/unsafe-eval` in `apps/web/src/game/render/pixi/index.ts`, or the game
doesn't start.

<!-- ── quickdraw-game:end ── -->

## Scaling caveat

The rate limiters (HTTP and socket) count per process: behind N instances
the effective limit is N times as high. Several nodes run behind one Valkey
(`setupRedisAdapter`, quickdraw's `docs/deploying.md`); give the HTTP
limiters a shared store before scaling out.

<!-- ── quickdraw-game:start ── -->

The game sim also requires a single instance (see game-patterns.md).

<!-- ── quickdraw-game:end ── -->

<!-- ── quickdraw-experimental:start ── -->

So does a board: the process that has it open puts its strokes in order.

<!-- ── quickdraw-experimental:end ── -->
