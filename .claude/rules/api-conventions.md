---
paths:
  - "apps/api/**/*"
---

# API Conventions

The framework's rules for services, access and tests are the linked
`quickdraw-services.md`, `quickdraw-access.md` and `quickdraw-testing.md`.
This is how the API app is put together.

## One server, three transports

`apps/api/src/app.ts` says what the server is (`defineApp`, from
`@fitzzero/quickdraw-core/server/app`): its services, its sign-in, its own routes and what an
agent gets of it. `index.ts` starts it, `mcp-server.ts` serves it to an agent, and a test
builds it over its own database (`app.build`, `testServer`). quickdraw brings the headers, CORS
from the allowed origins, a 100 kB JSON body, `/health` and `/api`, the sign-in's routes, the
limits, traces, the refusals to start with a wrong setting, and the end when the process is told
to stop. Never build an Express app or a `createServer` beside it.

- **A route** goes in `routes`: it comes after the sign-in's and before the answer for errors.
- **What a service holds in memory** opens in its `onStart`, and what that gives back ends it.
  `close()` waits for it before anybody is disconnected and while the database is still there.
- **A setting that can be wrong** has a function in `problems`.
- **What `defineApp` fills in by itself** isn't said again: `rateLimit`, `http.rateLimit`,
  `callStats` and `stallWatchdog` belong in `server` only with another value.

<!-- ── quickdraw-game:start ── -->

`routes` also starts the game (`startGame` in `services/game/start.ts`): the
world's row and chat (`ensureGlobalWorld`), then the runtime and its loop
(`game-patterns.md`). The game
service brings its own room-leave and host-leave hooks, so no root passes
one, and the server serves peer links (`peers: true`, which host mode needs:
a party's host serves its world over them; every server the game runs in
sets it, the test apps and the bench's included).

<!-- ── quickdraw-game:end ── -->

Every service in `services/index.ts` is served three ways from the same
dispatcher, access checks and tracked writes:

- **Socket.IO**, protocol 5: the web client.
  <!-- ── quickdraw-game:start ── -->
  The netcode bench's bot clients speak it too.
  <!-- ── quickdraw-game:end ── -->
- **HTTP**: `POST /qd/{service}/{method}`, with the session cookie or a
  bearer token, 300 calls a minute.
- **MCP**: `apps/api/src/mcp-server.ts` serves every method as a tool over
  stdio (`startMcp`; what it leaves out and adds is `mcp` in `app.ts`), described by the
  method's `describe`, acting as `MCP_USER_ID` with that user's grants
  (anonymous without it). Its caller is `kind: "agent"`, so a service or
  method with `kinds: ["user"]` refuses it whatever the user's grants: such
  methods are not served there (`pushService`, `chatService.deleteChat` and
  `adminDelete`, `userService.adminCreate`, `adminUpdate`,
  `adminDelete` and `adminSetGrants`), so the tool list names only what an agent may call. The
  root `.mcp.json` runs it
  through `scripts/load-env.sh`; `bun run build` first, then `bun run mcp`
  in `apps/api` to run it by hand.
  <!-- ── quickdraw-game:start ── -->
  `gameService` is not served there: every game method acts on the live
  sim and its players' sockets, and the MCP process runs no sim.
  <!-- ── quickdraw-game:end ── -->
  <!-- ── quickdraw-experimental:start ── -->
  `boardService` is not served there: an open board lives in the API's
  memory, and the MCP process would write past it. Its tools for boards
  (`board-tools.ts`) call the API instead, with a key (`auth.md`).
  <!-- ── quickdraw-experimental:end ── -->

## Data goes through services, not REST

Never add a REST endpoint for data: add a method to a service. REST is only
for the auth routes (the kit's, its public `GET /auth/providers` among them,
plus the app's own sign-in routes), `/health`, the service worker's two
addresses (`GET /api/push/sw.js` and `POST /api/push/resubscribe`: it has no
socket, and `defineApp` brings both with the push kit) and inbound webhooks. An app REST route:

- authenticates with `requireSession(keys, { loadPrincipal: userPrincipal })`
  from `@fitzzero/quickdraw-core/server/auth` (a live session from the cookie
  or a bearer token; it answers 401 itself, and 403 for the cookie sent from
  a page outside the auth routes' allowed origins), and reads it with
  `sessionOf<AppPrincipal>(req)` (`{ userId, sessionId, principal }`, typed,
  no cast of `req`; `userPrincipal` from `quickdraw.ts` gives the principal
  its kind). Pass the `keys` that `routes` gets: the origin list is that of the auth
  routes writing to the same session store object, and with another store
  object (a second `prismaSessions(...)`) no page may use the cookie;
- validates its body with `validateRequest(schema, req.body, res)` from
  `@fitzzero/quickdraw-core/server/app`;
- does the work by calling the service in process
  (`qd.caller(principal).chatService.createChat(body)`, which loads the
  user's grants as a socket's handshake does), so the method's validation,
  access check and tracked writes are the socket's;
- is rate limited with a limiter from `@fitzzero/quickdraw-core/server/express`
  (`createAuthLimiter()`, `createPublicApiLimiter()`, `createWebhookLimiter()`).

## Limits and errors

- The socket rate limit is `createServer`'s 600 events a minute,
  subscriptions, channels and cancels not counted, keyed by principal
  (`rateLimit: { keyBy: "principal", exemptKinds: ["agent"] }`): one budget
  for a signed-in user across all their tabs, one for each anonymous socket,
  none for an agent's socket. A `[quickdraw:repeated-call]` warning means a
  client loop: fix the client, never raise the limit.
- Expected failures throw `QuickdrawError` with a code (`NOT_FOUND`,
  `CONFLICT`, `VALIDATION`, ...); anything else reaches the caller as
  `INTERNAL`.
- What a route throws, or a body that is refused, gets the status's own words
  for an answer, and one line in the log: `info` for a 4xx, `error` with the
  stack for a 5xx.
- Log with `logger` or `createServiceLogger(name)` from
  `apps/api/src/utils/logger.ts`, never `console`. An error goes in as it is:
  `{ userId, error }`. What Prisma says of a row's values stays out of the line.
- quickdraw watches the event loop (`stallWatchdog`): a window
  (10 s) whose 99th-percentile delay passes 200 ms, or one delay 1 s, logs a
  warning naming its slowest methods. Fix the handler that holds the loop.
  <!-- ── quickdraw-game:start ── -->
  The game's tick runs on the same loop and no warning names it: when every
  method a warning names is fast, measure the sim (`bun run bench:netcode`
  reports the tick's p95).
  <!-- ── quickdraw-game:end ── -->

## Utilities

`apps/api/src/utils/` has the logger and the origins of a pod's previews. `safeImageUrl`
(https avatars only), `validateRequest` (a REST route's body) and `rawBodyOf` (a webhook's
signature) come from `@fitzzero/quickdraw-core/server/app`. Add a helper with
its first caller; the template's git history keeps its unused ones (a
pasted-token sanitizer, a timing-safe compare, slugs). Secrets a user
pastes go through `encrypt` from `@fitzzero/quickdraw-core/server`.

<!-- ── quickdraw-game:start ── -->

The game adds a small `TTLCache`, which keeps each user's wrong party codes
for a minute.

<!-- ── quickdraw-game:end ── -->
