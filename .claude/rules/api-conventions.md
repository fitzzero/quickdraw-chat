---
paths:
  - "apps/api/**/*"
---

# API Conventions

The framework's rules for services, access and tests are the linked
`quickdraw-services.md`, `quickdraw-access.md` and `quickdraw-testing.md`.
This is how the API app is put together.

## One server, three transports

`apps/api/src/index.ts` is the composition root: an Express app (helmet,
CORS from the auth's allowed origins, cookie-parser, a 100 kB JSON body,
`/health`), the auth routes, then
`qd.createServer({ app, services, db, auth, cors, http })`.

<!-- ── quickdraw-game:start ── -->

Before it, the game's world row and chat are made (`ensureGlobalWorld`);
after it, the game's runtime and loop start (`game-patterns.md`). The game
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
  bearer token (`http.rateLimit: createCallLimiter()`, since the HTTP
  transport has no limit of its own).
- **MCP**: `apps/api/src/mcp-server.ts` serves every method as a tool over
  stdio (`createMcpRegistry` + `createMcpStdioServer`), described by the
  method's `describe`, acting as `MCP_USER_ID` with that user's grants
  (anonymous without it). Its caller is `kind: "agent"`, so a service or
  method with `kinds: ["user"]` refuses it whatever the user's grants: such
  methods are not served there (`pushService`, `chatService.deleteChat` and
  `adminDelete`, `userService.adminCreate`, `adminUpdate` and
  `adminDelete`), so the tool list names only what an agent may call. The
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
plus the app's own sign-in routes), `/health`, the service worker's
`POST /api/push/resubscribe` (a service worker has no socket) and inbound
webhooks. An app REST route:

- authenticates with `requireSession(auth.keys, { loadPrincipal: userPrincipal })`
  from `@fitzzero/quickdraw-core/server/auth` (a live session from the cookie
  or a bearer token; it answers 401 itself, and 403 for the cookie sent from
  a page outside the auth routes' allowed origins), and reads it with
  `sessionOf<AppPrincipal>(req)` (`{ userId, sessionId, principal }`, typed,
  no cast of `req`; `userPrincipal` from `quickdraw.ts` gives the principal
  its kind). Pass `auth.keys` itself: the origin list is that of the auth
  routes writing to the same session store object, and with another store
  object (a second `prismaSessions(...)`) no page may use the cookie;
- validates its body with `validateRequest(schema, req.body, res)` from
  `apps/api/src/utils/validate-request.ts`;
- does the work by calling the service in process
  (`qd.caller(principal).pushService.subscribePush(body)`, which loads the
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
- `errorHandler` (`apps/api/src/utils/error-handler.ts`) stays after the last
  route in `index.ts`: register a new route above it. It answers what a route
  throws or `express.json` refuses with the status's own words, and logs one
  line: `info` for a 4xx, `error` with the stack for a 5xx.
- Log with `logger` or `createServiceLogger(name)` from
  `apps/api/src/utils/logger.ts`, never `console`.
- `createServer({ stallWatchdog: true })` watches the event loop: a window
  (10 s) whose 99th-percentile delay passes 200 ms, or one delay 1 s, logs a
  warning naming its slowest methods. Fix the handler that holds the loop.
  <!-- ── quickdraw-game:start ── -->
  The game's tick runs on the same loop and no warning names it: when every
  method a warning names is fast, measure the sim (`bun run bench:netcode`
  reports the tick's p95).
  <!-- ── quickdraw-game:end ── -->

## Utilities

`apps/api/src/utils/`: `safeImageUrl` (https avatars only),
`validateRequest` (a REST route's body), `errorHandler` and the logger. Add a helper with
its first caller; the template's git history keeps its unused ones (a
pasted-token sanitizer, a timing-safe compare, slugs). Secrets a user
pastes go through `encrypt` from `@fitzzero/quickdraw-core/server`.

<!-- ── quickdraw-game:start ── -->

The game adds a small `TTLCache`, which keeps each user's wrong party codes
for a minute.

<!-- ── quickdraw-game:end ── -->
